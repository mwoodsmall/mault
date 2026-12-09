import { canvasFrameBlob } from "@/features/calibration/lib/foil-lighting-capture";
import { detectCardCorners } from "@/features/scanner/lib/cornelius";
import { dewarpCard } from "@/features/scanner/lib/perspective-warp";
import { releaseCanvases } from "@/features/scanner/lib/scan-canvas";
import type {
  FoilLightingCardFrames,
  FoilLightingFrame,
  FoilLightingFrameSnapshot,
} from "@/lib/interfaces/calibration";
import {
  FOIL_LIGHTING_CARD_DETECTION_KEY,
  FOIL_LIGHTING_CARD_HEIGHT,
  FOIL_LIGHTING_CARD_WIDTH,
} from "@magic-vault/shared";

export function snapshotFrameCanvas(
  source: HTMLCanvasElement,
): HTMLCanvasElement {
  const snapshot = document.createElement("canvas");
  snapshot.width = source.width;
  snapshot.height = source.height;
  const context = snapshot.getContext("2d", { willReadFrequently: true });
  if (!context) throw new Error("Could not get canvas context");
  context.drawImage(source, 0, 0);
  return snapshot;
}

export async function dewarpFoilLightingFrames(
  snapshots: FoilLightingFrameSnapshot[],
): Promise<FoilLightingCardFrames | null> {
  const detectionFrame = snapshots.find(
    (snapshot) => snapshot.lighting === FOIL_LIGHTING_CARD_DETECTION_KEY,
  );
  if (!detectionFrame) return null;
  const detection = await detectCardCorners(detectionFrame.canvas, 0);
  if (!detection.cardPresent || !detection.contour) return null;

  const frames: FoilLightingFrame[] = [];
  for (const snapshot of snapshots) {
    const cardCanvas = dewarpCard(
      snapshot.canvas,
      detection.contour,
      FOIL_LIGHTING_CARD_WIDTH,
      FOIL_LIGHTING_CARD_HEIGHT,
    );
    const image = await canvasFrameBlob(cardCanvas);
    releaseCanvases([cardCanvas]);
    if (!image) return null;
    frames.push({ lighting: snapshot.lighting, image });
  }
  return {
    contour: detection.contour,
    width: FOIL_LIGHTING_CARD_WIDTH,
    height: FOIL_LIGHTING_CARD_HEIGHT,
    frames,
  };
}
