import { parseFirmwareLedStates } from "@/features/admin/lib/kit-led-states";
import { useDevice } from "@/features/calibration/api/use-device";
import { useFeederConfig } from "@/features/calibration/api/use-feeder-config";
import { useModuleCount } from "@/features/calibration/api/use-module-count";
import {
  canvasFrameBlob,
  dropCardAndFeedNext,
  feedFirstCard,
  foilLightingCameraSettings,
  foilLightingCaptureFiles,
  runFoilLightingCapture,
  runFoilLightingStack,
  saveFoilLightingCaptureFiles,
} from "@/features/calibration/lib/foil-lighting-capture";
import {
  dewarpFoilLightingFrames,
  snapshotFrameCanvas,
} from "@/features/calibration/lib/foil-lighting-dewarp";
import { releaseCanvases } from "@/features/scanner/lib/scan-canvas";
import { useCameraContext } from "@/features/scanner/api/use-camera";
import { useSerial } from "@/features/scanner/api/use-serial";
import { FOIL_LIGHTING_COMMAND_TIMEOUT_MS } from "@/lib/constants/calibration";
import type {
  DirectoryPickerWindow,
  FoilLightingCaptureResult,
  FoilLightingCaptureStatus,
  FoilLightingCardFrames,
  FoilLightingFrameSnapshot,
  FoilLightingNextCardOutcome,
  FoilLightingPreview,
} from "@/lib/interfaces/calibration";
import type { FoilLightingCaptureFormValues } from "@/schemas/foil-lighting-capture.schema";
import {
  FEEDER_RESPONSE_TIMEOUT_MS,
  GET_LEDS_COMMAND,
  JAM_COMMAND_TIMEOUT_MS,
  SORTER_LED_DEFAULT_BRIGHTNESS,
  feederTestBottomBinRoute,
  parseSerialReply,
  supportsSorterLeds,
  type FirmwareLedState,
  type FirmwareLedUpdate,
  type FoilLightingKey,
} from "@magic-vault/shared";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type RefObject,
} from "react";

function waitMs(durationMs: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, durationMs));
}

function revokePreviews(previews: FoilLightingPreview[]): void {
  for (const preview of previews) URL.revokeObjectURL(preview.url);
}

export function useFoilLightingCapture(
  canvasRef: RefObject<HTMLCanvasElement | null>,
  drawCurrentFrame: () => void,
) {
  const { sendRequest, sendRoute, isConnected, isReady, firmwareVersion } =
    useSerial();
  const moduleCount = useModuleCount();
  const { feederConfig } = useFeederConfig();
  const device = useDevice();
  const {
    imageControlRanges,
    imageControlValues,
    focusRange,
    focusDistance,
    zoomRange,
    zoomLevel,
  } = useCameraContext();
  const cameraSettings = useMemo(
    () =>
      foilLightingCameraSettings(imageControlRanges, imageControlValues, {
        focusRange,
        focusDistance,
        zoomRange,
        zoomLevel,
      }),
    [
      imageControlRanges,
      imageControlValues,
      focusRange,
      focusDistance,
      zoomRange,
      zoomLevel,
    ],
  );
  const brightness = device?.ledBrightness ?? SORTER_LED_DEFAULT_BRIGHTNESS;
  const isFirmwareSupported = supportsSorterLeds(firmwareVersion);
  const [status, setStatus] = useState<FoilLightingCaptureStatus>("idle");
  const [activeLighting, setActiveLighting] = useState<FoilLightingKey | null>(null);
  const [previews, setPreviews] = useState<FoilLightingPreview[]>([]);
  const [savedCaptureCount, setSavedCaptureCount] = useState(0);
  const [isCardMissingFromLastCapture, setIsCardMissingFromLastCapture] =
    useState(false);
  const [directory, setDirectory] = useState<FileSystemDirectoryHandle | null>(null);
  const [isRunningStack, setIsRunningStack] = useState(false);
  const [isStackStopRequested, setIsStackStopRequested] = useState(false);
  const [stackCapturedCount, setStackCapturedCount] = useState(0);
  const isStackStopRequestedRef = useRef(false);
  const previewsRef = useRef<FoilLightingPreview[]>([]);
  const canChooseDirectory =
    typeof (window as Window & DirectoryPickerWindow).showDirectoryPicker ===
    "function";

  useEffect(
    () => () => {
      isStackStopRequestedRef.current = true;
      revokePreviews(previewsRef.current);
    },
    [],
  );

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
    async (
      values: FoilLightingCaptureFormValues,
    ): Promise<FoilLightingCaptureStatus> => {
      const canvas = canvasRef.current;
      if (!canvas || canvas.width === 0) {
        setStatus("cameraFailed");
        return "cameraFailed";
      }
      setStatus("capturing");
      let failedStatus: FoilLightingCaptureStatus = "ledFailed";
      let result: FoilLightingCaptureResult;
      let cardFrames: FoilLightingCardFrames | null;
      let activeLightingKey: FoilLightingKey | null = null;
      const snapshots: FoilLightingFrameSnapshot[] = [];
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
            drawCurrentFrame();
            const snapshot = snapshotFrameCanvas(canvas);
            if (activeLightingKey) {
              snapshots.push({ lighting: activeLightingKey, canvas: snapshot });
            }
            const frame = await canvasFrameBlob(snapshot);
            if (!frame) {
              failedStatus = "cameraFailed";
              throw new Error("camera frame unavailable");
            }
            return frame;
          },
          waitMs,
          onLightingChange: (lighting) => {
            activeLightingKey = lighting;
            setActiveLighting(lighting);
          },
        });
        cardFrames = await dewarpFoilLightingFrames(snapshots).catch(
          () => null,
        );
      } catch {
        setStatus(failedStatus);
        setActiveLighting(null);
        return failedStatus;
      } finally {
        releaseCanvases(snapshots.map((snapshot) => snapshot.canvas));
      }
      setActiveLighting(null);
      setIsCardMissingFromLastCapture(!cardFrames);

      revokePreviews(previewsRef.current);
      previewsRef.current = (cardFrames ?? result).frames.map((frame) => ({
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
            cardFrames,
            cameraSettings,
            result,
          }),
          values.cardFinish,
          directory,
        );
      } catch {
        setStatus("saveFailed");
        return "saveFailed";
      }
      setSavedCaptureCount((count) => count + 1);
      setStatus("saved");
      return "saved";
    },
    [
      brightness,
      canvasRef,
      drawCurrentFrame,
      directory,
      firmwareVersion,
      sendLedCommand,
      cameraSettings,
    ],
  );

  const sendParsed = useCallback(
    async (command: object, timeoutMs: number) => {
      const { sent, line } = await sendRequest(command, timeoutMs);
      return sent ? parseSerialReply(line) : null;
    },
    [sendRequest],
  );
  const feedOnce = useCallback(
    () => sendParsed({ feeder: true }, FEEDER_RESPONSE_TIMEOUT_MS),
    [sendParsed],
  );

  const feedNextCard =
    useCallback(async (): Promise<FoilLightingNextCardOutcome> => {
      setStatus("feedingNextCard");
      const outcome = await dropCardAndFeedNext({
        routeCardToBottomBin: () =>
          sendRoute(feederTestBottomBinRoute(moduleCount), {
            requireLoadedCard: true,
          }),
        readSensors: () => sendParsed({ readIR: true }, JAM_COMMAND_TIMEOUT_MS),
        feedOnce,
        feedRetryCount: feederConfig.feedRetryCount,
      }).catch((): FoilLightingNextCardOutcome => "feedFailed");
      setStatus(outcome);
      return outcome;
    }, [
      sendParsed,
      feedOnce,
      sendRoute,
      moduleCount,
      feederConfig.feedRetryCount,
    ]);

  const captureStack = useCallback(
    async (values: FoilLightingCaptureFormValues) => {
      isStackStopRequestedRef.current = false;
      setIsStackStopRequested(false);
      setStackCapturedCount(0);
      setIsRunningStack(true);
      try {
        setStatus(
          await runFoilLightingStack({
            feedFirstCard: () => {
              setStatus("feedingNextCard");
              return feedFirstCard({
                feedOnce,
                feedRetryCount: feederConfig.feedRetryCount,
              }).catch((): FoilLightingNextCardOutcome => "feedFailed");
            },
            captureCard: async () => {
              const captured = await capture(values);
              if (captured === "saved") {
                setStackCapturedCount((count) => count + 1);
              }
              return captured;
            },
            dropCardAndFeedNext: feedNextCard,
            isStopRequested: () => isStackStopRequestedRef.current,
          }),
        );
      } finally {
        setIsRunningStack(false);
      }
    },
    [capture, feedNextCard, feedOnce, feederConfig.feedRetryCount],
  );

  const requestStackStop = useCallback(() => {
    isStackStopRequestedRef.current = true;
    setIsStackStopRequested(true);
  }, []);

  return {
    status,
    activeLighting,
    previews,
    savedCaptureCount,
    isCardMissingFromLastCapture,
    isConnected,
    isSorterReady: isReady,
    isFirmwareSupported,
    directoryName: directory?.name ?? null,
    canChooseDirectory,
    chooseDirectory,
    capture,
    feedNextCard,
    captureStack,
    requestStackStop,
    isRunningStack,
    isStackStopRequested,
    stackCapturedCount,
    isCameraOnAuto: Object.values(cameraSettings).some(
      (setting) => setting.mode === "auto",
    ),
  };
}
