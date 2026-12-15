import {
  FOIL_LIGHTING_CARD_FILE_SUFFIX,
  FOIL_LIGHTING_FILE_NAME_PART,
  FOIL_LIGHTING_FILE_WRITE_ATTEMPTS,
  FOIL_LIGHTING_FILE_WRITE_RETRY_WAIT_MS,
  FOIL_LIGHTING_FINISH_FOLDER,
  FOIL_LIGHTING_FRAME_MIME_TYPE,
} from "@/lib/constants/calibration";
import { downloadBlob } from "@/lib/download";
import type {
  DropCardAndFeedNextInput,
  FeedFirstCardInput,
  FoilLightingCameraLens,
  FoilLightingCameraSettings,
  FoilLightingCaptureFile,
  FoilLightingCaptureFilesInput,
  FoilLightingCaptureResult,
  FoilLightingCaptureStatus,
  FoilLightingFrame,
  FoilLightingNextCardOutcome,
  RunFoilLightingCaptureInput,
  RunFoilLightingStackInput,
} from "@/lib/interfaces/calibration";
import type {
  CameraImageControlKey,
  CameraImageControlRanges,
  CameraImageControlValues,
} from "@/lib/interfaces/scanner";
import type { FoilLightingCaptureFormValues } from "@/schemas/foil-lighting-capture.schema";
import {
  type SerialReply,
  FOIL_LIGHTING_SETTLE_MS,
  FOIL_LIGHTING_STATES,
  classifyFeedReply,
  classifyRouteReply,
  feedNextCardAfterRoutedCard,
  feedWithRetries,
  foilLightingLedUpdates,
  ledUpdatesToRestore,
} from "@magic-vault/shared";

export async function runFoilLightingCapture<Image = Blob>(
  input: RunFoilLightingCaptureInput<Image>,
): Promise<FoilLightingCaptureResult<Image>> {
  const ledStatesBeforeCapture = await input.readLedStates();
  const frames: FoilLightingFrame<Image>[] = [];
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

export async function dropCardAndFeedNext({
  routeCardToBottomBin,
  readSensors,
  feedOnce,
  feedRetryCount,
}: DropCardAndFeedNextInput): Promise<FoilLightingNextCardOutcome> {
  const dropped = classifyRouteReply(await routeCardToBottomBin());
  if (dropped.kind !== "routed" && dropped.kind !== "noLoadedCard")
    return "dropFailed";
  const fed = await feedNextCardAfterRoutedCard({
    readSensors,
    feedOnce,
    replyOf: (reply) => reply,
    retryCount: feedRetryCount,
  });
  if (fed.kind === "stuckInModuleOne") return "cardStuck";
  return fedCardOutcome(fed.result);
}

function fedCardOutcome(reply: SerialReply | null): FoilLightingNextCardOutcome {
  const arrival = classifyFeedReply(reply);
  if (arrival.kind === "cardArrived") return "cardReady";
  return arrival.kind === "hopperEmpty" ? "hopperEmpty" : "feedFailed";
}

export async function feedFirstCard({
  feedOnce,
  feedRetryCount,
}: FeedFirstCardInput): Promise<FoilLightingNextCardOutcome> {
  return fedCardOutcome(
    await feedWithRetries(feedOnce, (reply) => reply, feedRetryCount),
  );
}

export async function runFoilLightingStack(
  input: RunFoilLightingStackInput,
): Promise<FoilLightingCaptureStatus> {
  let nextCard = await input.feedFirstCard();
  if (nextCard === "hopperEmpty") return "hopperEmpty";
  while (nextCard === "cardReady") {
    const captured = await input.captureCard();
    if (captured !== "saved") return captured;
    nextCard = await input.dropCardAndFeedNext();
    if (nextCard === "cardReady" && input.isStopRequested()) {
      return "stackStopped";
    }
  }
  return nextCard === "hopperEmpty" ? "stackDone" : nextCard;
}

export function foilLightingCameraSettings(
  ranges: CameraImageControlRanges,
  values: CameraImageControlValues,
  lens: FoilLightingCameraLens,
): FoilLightingCameraSettings {
  const settingOf = (isAvailable: boolean, value: number | null) => {
    if (!isAvailable) return { mode: "unavailable" as const, value: null };
    return value === null
      ? { mode: "auto" as const, value: null }
      : { mode: "locked" as const, value };
  };
  const imageControlOf = (key: CameraImageControlKey) =>
    settingOf(ranges[key] !== null, values[key]);
  return {
    exposure: imageControlOf("exposure"),
    whiteBalance: imageControlOf("whiteBalance"),
    focus: settingOf(lens.focusRange !== null, lens.focusDistance),
    zoom: settingOf(
      lens.zoomRange !== null && lens.zoomLevel !== null,
      lens.zoomLevel,
    ),
  };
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
  cameraSettings,
  cardFrames,
  result,
}: FoilLightingCaptureFilesInput): FoilLightingCaptureFile[] {
  const captureId = foilLightingCaptureId(capturedAt, values.note);
  const frameFiles = result.frames.map((frame) => ({
    lighting: frame.lighting,
    name: `${captureId}-${FOIL_LIGHTING_FILE_NAME_PART[frame.lighting]}.png`,
    blob: frame.image,
  }));
  const cardFiles = (cardFrames?.frames ?? []).map((frame) => ({
    lighting: frame.lighting,
    name: `${captureId}-${FOIL_LIGHTING_FILE_NAME_PART[frame.lighting]}${FOIL_LIGHTING_CARD_FILE_SUFFIX}.png`,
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
    cameraSettings,
    cardContour: cardFrames?.contour ?? null,
    cardWidth: cardFrames?.width ?? null,
    cardHeight: cardFrames?.height ?? null,
    frames: frameFiles.map((file) => ({
      lighting: file.lighting,
      file: file.name,
      cardFile:
        cardFiles.find((cardFile) => cardFile.lighting === file.lighting)
          ?.name ?? null,
      isLedLit: FOIL_LIGHTING_STATES.find((state) => state.key === file.lighting)
        ?.isLedLit,
    })),
    ledStatesBeforeCapture: result.ledStatesBeforeCapture,
  };
  return [
    ...[...frameFiles, ...cardFiles].map(({ name, blob }) => ({ name, blob })),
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
  waitMs: (ms: number) => Promise<void> = waitForMs,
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
    await writeFileWithRetries(folder, file, waitMs);
  }
}

async function writeFileWithRetries(
  folder: FileSystemDirectoryHandle,
  file: FoilLightingCaptureFile,
  waitMs: (ms: number) => Promise<void>,
): Promise<void> {
  for (let attempt = 1; ; attempt++) {
    try {
      const handle = await folder.getFileHandle(file.name, { create: true });
      const writable = await handle.createWritable();
      await writable.write(file.blob);
      await writable.close();
      return;
    } catch (error) {
      if (attempt >= FOIL_LIGHTING_FILE_WRITE_ATTEMPTS) throw error;
      await waitMs(FOIL_LIGHTING_FILE_WRITE_RETRY_WAIT_MS * attempt);
    }
  }
}

function waitForMs(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export function canvasFrameBlob(canvas: HTMLCanvasElement): Promise<Blob | null> {
  return new Promise((resolve) => {
    canvas.toBlob(resolve, FOIL_LIGHTING_FRAME_MIME_TYPE);
  });
}
