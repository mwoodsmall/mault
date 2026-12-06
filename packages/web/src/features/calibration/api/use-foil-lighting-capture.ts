import { parseFirmwareLedStates } from "@/features/admin/lib/kit-led-states";
import { useDevice } from "@/features/calibration/api/use-device";
import {
  canvasFrameBlob,
  foilLightingCaptureFiles,
  runFoilLightingCapture,
  saveFoilLightingCaptureFiles,
} from "@/features/calibration/lib/foil-lighting-capture";
import { useSerial } from "@/features/scanner/api/use-serial";
import { FOIL_LIGHTING_COMMAND_TIMEOUT_MS } from "@/lib/constants/calibration";
import type {
  DirectoryPickerWindow,
  FoilLightingCaptureResult,
  FoilLightingCaptureStatus,
  FoilLightingPreview,
} from "@/lib/interfaces/calibration";
import type { FoilLightingCaptureFormValues } from "@/schemas/foil-lighting-capture.schema";
import {
  GET_LEDS_COMMAND,
  SORTER_LED_DEFAULT_BRIGHTNESS,
  parseSerialReply,
  supportsSorterLeds,
  type FirmwareLedState,
  type FirmwareLedUpdate,
  type FoilLightingKey,
} from "@magic-vault/shared";
import { useCallback, useEffect, useRef, useState, type RefObject } from "react";

function waitMs(durationMs: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, durationMs));
}

function revokePreviews(previews: FoilLightingPreview[]): void {
  for (const preview of previews) URL.revokeObjectURL(preview.url);
}

export function useFoilLightingCapture(
  canvasRef: RefObject<HTMLCanvasElement | null>,
) {
  const { sendRequest, isConnected, firmwareVersion } = useSerial();
  const device = useDevice();
  const brightness = device?.ledBrightness ?? SORTER_LED_DEFAULT_BRIGHTNESS;
  const isFirmwareSupported = supportsSorterLeds(firmwareVersion);
  const [status, setStatus] = useState<FoilLightingCaptureStatus>("idle");
  const [activeLighting, setActiveLighting] = useState<FoilLightingKey | null>(null);
  const [previews, setPreviews] = useState<FoilLightingPreview[]>([]);
  const [savedCaptureCount, setSavedCaptureCount] = useState(0);
  const [directory, setDirectory] = useState<FileSystemDirectoryHandle | null>(null);
  const previewsRef = useRef<FoilLightingPreview[]>([]);
  const canChooseDirectory =
    typeof (window as Window & DirectoryPickerWindow).showDirectoryPicker ===
    "function";

  useEffect(() => () => revokePreviews(previewsRef.current), []);

  const chooseDirectory = useCallback(async () => {
    const pickerWindow = window as Window & DirectoryPickerWindow;
    if (!pickerWindow.showDirectoryPicker) return;
    try {
      setDirectory(await pickerWindow.showDirectoryPicker({ mode: "readwrite" }));
    } catch {
      return;
    }
  }, []);

  const sendLedCommand = useCallback(
    async (command: object): Promise<string> => {
      const result = await sendRequest(command, FOIL_LIGHTING_COMMAND_TIMEOUT_MS);
      if (!result.sent || !result.line) throw new Error("no reply");
      return result.line;
    },
    [sendRequest],
  );

  const capture = useCallback(
    async (values: FoilLightingCaptureFormValues) => {
      const canvas = canvasRef.current;
      if (!canvas || canvas.width === 0) {
        setStatus("cameraFailed");
        return;
      }
      setStatus("capturing");
      let failedStatus: FoilLightingCaptureStatus = "ledFailed";
      let result: FoilLightingCaptureResult;
      try {
        result = await runFoilLightingCapture({
          brightness,
          readLedStates: async (): Promise<FirmwareLedState[][]> => {
            const ledStates = parseFirmwareLedStates(
              await sendLedCommand(GET_LEDS_COMMAND),
            );
            if (!ledStates) throw new Error("unreadable LED states");
            return ledStates;
          },
          sendLedUpdate: async (update: FirmwareLedUpdate) => {
            const reply = parseSerialReply(
              await sendLedCommand({ setLed: update }),
            );
            if (reply?.status !== "ok") throw new Error("LED command refused");
          },
          grabFrame: async () => {
            const frame = await canvasFrameBlob(canvas);
            if (!frame) {
              failedStatus = "cameraFailed";
              throw new Error("camera frame unavailable");
            }
            return frame;
          },
          waitMs,
          onLightingChange: setActiveLighting,
        });
      } catch {
        setStatus(failedStatus);
        setActiveLighting(null);
        return;
      }
      setActiveLighting(null);

      revokePreviews(previewsRef.current);
      previewsRef.current = result.frames.map((frame) => ({
        lighting: frame.lighting,
        url: URL.createObjectURL(frame.image),
      }));
      setPreviews(previewsRef.current);

      try {
        await saveFoilLightingCaptureFiles(
          foilLightingCaptureFiles({
            capturedAt: new Date(),
            values,
            firmwareVersion,
            brightness,
            frameSize: { width: canvas.width, height: canvas.height },
            result,
          }),
          values.cardFinish,
          directory,
        );
      } catch {
        setStatus("saveFailed");
        return;
      }
      setSavedCaptureCount((count) => count + 1);
      setStatus("saved");
    },
    [brightness, canvasRef, directory, firmwareVersion, sendLedCommand],
  );

  return {
    status,
    activeLighting,
    previews,
    savedCaptureCount,
    isConnected,
    isFirmwareSupported,
    directoryName: directory?.name ?? null,
    canChooseDirectory,
    chooseDirectory,
    capture,
  };
}
