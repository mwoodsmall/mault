import {
  FOIL_LIGHTING_FILE_NAME_PART,
  FOIL_LIGHTING_FINISH_FOLDER,
  FOIL_LIGHTING_FRAME_MIME_TYPE,
} from "@/lib/constants/calibration";
import { downloadBlob } from "@/lib/download";
import type {
  FoilLightingCaptureFile,
  FoilLightingCaptureFilesInput,
  FoilLightingCaptureResult,
  FoilLightingFrame,
  RunFoilLightingCaptureInput,
} from "@/lib/interfaces/calibration";
import type { FoilLightingCaptureFormValues } from "@/schemas/foil-lighting-capture.schema";
import {
  FOIL_LIGHTING_SETTLE_MS,
  FOIL_LIGHTING_STATES,
  foilLightingLedUpdates,
  ledUpdatesToRestore,
} from "@magic-vault/shared";

export async function runFoilLightingCapture(
  input: RunFoilLightingCaptureInput,
): Promise<FoilLightingCaptureResult> {
  const ledStatesBeforeCapture = await input.readLedStates();
  const frames: FoilLightingFrame[] = [];
  try {
    for (const state of FOIL_LIGHTING_STATES) {
      input.onLightingChange(state.key);
      for (const update of foilLightingLedUpdates(state, input.brightness)) {
        await input.sendLedUpdate(update);
      }
      await input.waitMs(FOIL_LIGHTING_SETTLE_MS);
      frames.push({ lighting: state.key, image: await input.grabFrame() });
    }
  } finally {
    for (const update of ledUpdatesToRestore(ledStatesBeforeCapture)) {
      await input.sendLedUpdate(update);
    }
  }
  return { frames, ledStatesBeforeCapture };
}

export function foilLightingCaptureId(capturedAt: Date, note: string): string {
  const timestamp = capturedAt
    .toISOString()
    .replace(/\.\d+Z$/, "")
    .replace(/[-:]/g, "");
  const noteSlug = note
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return noteSlug ? `${timestamp}-${noteSlug}` : timestamp;
}

export function foilLightingCaptureFiles({
  capturedAt,
  values,
  firmwareVersion,
  brightness,
  frameSize,
  result,
}: FoilLightingCaptureFilesInput): FoilLightingCaptureFile[] {
  const captureId = foilLightingCaptureId(capturedAt, values.note);
  const frameFiles = result.frames.map((frame) => ({
    lighting: frame.lighting,
    name: `${captureId}-${FOIL_LIGHTING_FILE_NAME_PART[frame.lighting]}.png`,
    blob: frame.image,
  }));
  const details = {
    capturedAt: capturedAt.toISOString(),
    cardFinish: values.cardFinish,
    note: values.note.trim(),
    firmwareVersion,
    brightness,
    settleMs: FOIL_LIGHTING_SETTLE_MS,
    frameWidth: frameSize.width,
    frameHeight: frameSize.height,
    frames: frameFiles.map((file) => ({
      lighting: file.lighting,
      file: file.name,
      isLedLit: FOIL_LIGHTING_STATES.find((state) => state.key === file.lighting)
        ?.isLedLit,
    })),
    ledStatesBeforeCapture: result.ledStatesBeforeCapture,
  };
  return [
    ...frameFiles.map(({ name, blob }) => ({ name, blob })),
    {
      name: `${captureId}.json`,
      blob: new Blob([JSON.stringify(details, null, 2)], {
        type: "application/json",
      }),
    },
  ];
}

export async function saveFoilLightingCaptureFiles(
  files: FoilLightingCaptureFile[],
  cardFinish: FoilLightingCaptureFormValues["cardFinish"],
  directory: FileSystemDirectoryHandle | null,
): Promise<void> {
  const finishFolder = FOIL_LIGHTING_FINISH_FOLDER[cardFinish];
  if (!directory) {
    for (const file of files) {
      downloadBlob(file.blob, `${finishFolder}-${file.name}`);
    }
    return;
  }
  const folder = await directory.getDirectoryHandle(finishFolder, {
    create: true,
  });
  for (const file of files) {
    const handle = await folder.getFileHandle(file.name, { create: true });
    const writable = await handle.createWritable();
    await writable.write(file.blob);
    await writable.close();
  }
}

export function canvasFrameBlob(canvas: HTMLCanvasElement): Promise<Blob | null> {
  return new Promise((resolve) => {
    canvas.toBlob(resolve, FOIL_LIGHTING_FRAME_MIME_TYPE);
  });
}
