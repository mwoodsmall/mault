import { runFoilLightingCapture } from "@/features/calibration/lib/foil-lighting-capture";
import { dewarpFoilLightingCardImages } from "@/features/calibration/lib/foil-lighting-dewarp";
import { releaseCanvases } from "@/features/scanner/lib/scan-canvas";
import type { MeasureFoilLightingCardInput } from "@/lib/interfaces/calibration";
import {
  FOIL_LIGHTING_DETECTION_BRIGHTNESS,
  FOIL_LIGHTING_DETECTION_UNLIT_KEY,
  FOIL_LIGHTING_SINGLE_LED_KEYS,
  foilLightingCardProfile,
  type FoilLightingCardProfile,
  type FoilLightingDetectionSettings,
  type FoilLightingSingleLedKey,
  type RgbaImage,
} from "@magic-vault/shared";
import i18n from "i18next";

export function formatGlintShare(glintShare: number): string {
  return new Intl.NumberFormat(i18n.language, {
    style: "percent",
    maximumSignificantDigits: 2,
  }).format(glintShare);
}

export function formatLedNumbers(
  litLedKeys: readonly FoilLightingSingleLedKey[],
): string {
  return new Intl.ListFormat(i18n.language, { style: "narrow" }).format(
    litLedKeys.map((key) =>
      String(FOIL_LIGHTING_SINGLE_LED_KEYS.indexOf(key) + 1),
    ),
  );
}

export function formatCameraExposure(cameraExposure: number): string {
  return new Intl.NumberFormat(i18n.language, {
    maximumFractionDigits: 2,
  }).format(cameraExposure);
}

export function areSameFoilLightingSettings(
  first: FoilLightingDetectionSettings,
  second: FoilLightingDetectionSettings,
): boolean {
  return (
    first.cameraExposure === second.cameraExposure &&
    first.glintShareThreshold === second.glintShareThreshold &&
    first.glintMaxUnlitLevel === second.glintMaxUnlitLevel &&
    first.clippedChannelLevel === second.clippedChannelLevel &&
    first.litLedKeys.join() === second.litLedKeys.join()
  );
}

export async function measureFoilLightingCard(
  input: MeasureFoilLightingCardInput,
): Promise<FoilLightingCardProfile | null> {
  const grabbedCanvases: HTMLCanvasElement[] = [];
  try {
    const capture = await runFoilLightingCapture<HTMLCanvasElement>({
      brightness: FOIL_LIGHTING_DETECTION_BRIGHTNESS,
      readLedStates: input.sorter.readLedStates,
      sendLedUpdate: input.sorter.sendLedUpdate,
      grabFrame: async () => {
        const canvas = await input.grabFrame();
        grabbedCanvases.push(canvas);
        return canvas;
      },
      waitMs: input.waitMs,
      onLightingChange: input.onLightingChange,
    });
    const cardImages = await dewarpFoilLightingCardImages(
      capture.frames.map((frame) => ({
        lighting: frame.lighting,
        canvas: frame.image,
      })),
    );
    const unlit = cardImages?.get(FOIL_LIGHTING_DETECTION_UNLIT_KEY);
    const singleLedImages = FOIL_LIGHTING_SINGLE_LED_KEYS.flatMap(
      (key): RgbaImage[] => {
        const image = cardImages?.get(key);
        return image ? [image] : [];
      },
    );
    if (!unlit || singleLedImages.length !== FOIL_LIGHTING_SINGLE_LED_KEYS.length)
      return null;
    return foilLightingCardProfile(singleLedImages, unlit);
  } finally {
    releaseCanvases(grabbedCanvases);
  }
}
