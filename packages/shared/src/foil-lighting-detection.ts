import {
  FOIL_LIGHTING_ANALYSIS_HEIGHT,
  FOIL_LIGHTING_ANALYSIS_WIDTH,
  FOIL_LIGHTING_CLIPPED_CHANNEL_LEVEL,
  FOIL_LIGHTING_COLOR_SHIFT_MIN_LIT_SHARE,
  FOIL_LIGHTING_COLOR_SHIFT_PERCENTILE,
  FOIL_LIGHTING_COLOR_SHIFT_THRESHOLD,
  FOIL_LIGHTING_EDGE_MARGIN_X,
  FOIL_LIGHTING_EDGE_MARGIN_Y,
  FOIL_LIGHTING_GLINT_SHARE_THRESHOLD,
  FOIL_LIGHTING_MIN_LED_LIGHT,
} from "./constants/foil-lighting.constant";
import type { FoilDetection } from "./interfaces/foil-detection.interface";
import type { FoilLightingMeasurement } from "./interfaces/foil-lighting.interface";
import type { RgbaImage } from "./interfaces/vision-model.interface";

const LINEAR_LIGHT_BY_LEVEL = Float32Array.from({ length: 256 }, (_, level) => {
  const channel = level / 255;
  return channel <= 0.04045
    ? channel / 12.92
    : ((channel + 0.055) / 1.055) ** 2.4;
});

const ANALYSIS_PIXEL_COUNT =
  FOIL_LIGHTING_ANALYSIS_WIDTH * FOIL_LIGHTING_ANALYSIS_HEIGHT;

function analysisPixels(image: RgbaImage): Uint8Array {
  const pixels = new Uint8Array(ANALYSIS_PIXEL_COUNT * 3);
  const redOffset = image.channelOrder === "bgra" ? 2 : 0;
  const blueOffset = 2 - redOffset;
  for (let y = 0; y < FOIL_LIGHTING_ANALYSIS_HEIGHT; y++) {
    const top = Math.floor((y * image.height) / FOIL_LIGHTING_ANALYSIS_HEIGHT);
    const bottom = Math.max(
      top + 1,
      Math.floor(((y + 1) * image.height) / FOIL_LIGHTING_ANALYSIS_HEIGHT),
    );
    for (let x = 0; x < FOIL_LIGHTING_ANALYSIS_WIDTH; x++) {
      const left = Math.floor((x * image.width) / FOIL_LIGHTING_ANALYSIS_WIDTH);
      const right = Math.max(
        left + 1,
        Math.floor(((x + 1) * image.width) / FOIL_LIGHTING_ANALYSIS_WIDTH),
      );
      let red = 0;
      let green = 0;
      let blue = 0;
      for (let sourceY = top; sourceY < bottom; sourceY++) {
        for (let sourceX = left; sourceX < right; sourceX++) {
          const offset = (sourceY * image.width + sourceX) * 4;
          red += image.data[offset + redOffset];
          green += image.data[offset + 1];
          blue += image.data[offset + blueOffset];
        }
      }
      const sampleCount = (bottom - top) * (right - left);
      const target = (y * FOIL_LIGHTING_ANALYSIS_WIDTH + x) * 3;
      pixels[target] = Math.round(red / sampleCount);
      pixels[target + 1] = Math.round(green / sampleCount);
      pixels[target + 2] = Math.round(blue / sampleCount);
    }
  }
  return pixels;
}

function isInsideCardFace(pixelIndex: number): boolean {
  const x = pixelIndex % FOIL_LIGHTING_ANALYSIS_WIDTH;
  const y = Math.floor(pixelIndex / FOIL_LIGHTING_ANALYSIS_WIDTH);
  return (
    x >= FOIL_LIGHTING_ANALYSIS_WIDTH * FOIL_LIGHTING_EDGE_MARGIN_X &&
    x <= FOIL_LIGHTING_ANALYSIS_WIDTH * (1 - FOIL_LIGHTING_EDGE_MARGIN_X) &&
    y >= FOIL_LIGHTING_ANALYSIS_HEIGHT * FOIL_LIGHTING_EDGE_MARGIN_Y &&
    y <= FOIL_LIGHTING_ANALYSIS_HEIGHT * (1 - FOIL_LIGHTING_EDGE_MARGIN_Y)
  );
}

function percentile(values: number[], share: number): number {
  if (values.length === 0) return 0;
  const sorted = Float32Array.from(values).sort();
  return sorted[Math.min(sorted.length - 1, Math.floor(share * sorted.length))];
}

export function measureFoilLighting(
  litFrames: RgbaImage[],
  unlitFrame: RgbaImage,
): FoilLightingMeasurement | null {
  if (litFrames.length < 2) return null;
  const unlit = analysisPixels(unlitFrame);
  const lit = litFrames.map(analysisPixels);
  const minLitFramesPerPixel = Math.max(
    2,
    Math.ceil(lit.length * FOIL_LIGHTING_COLOR_SHIFT_MIN_LIT_SHARE),
  );
  const clippedCounts = lit.map(() => 0);
  const colorShifts: number[] = [];
  let facePixelCount = 0;

  for (let pixelIndex = 0; pixelIndex < ANALYSIS_PIXEL_COUNT; pixelIndex++) {
    if (!isInsideCardFace(pixelIndex)) continue;
    facePixelCount++;
    const offset = pixelIndex * 3;
    let litFrameCount = 0;
    let redSum = 0;
    let greenSum = 0;
    let redSquareSum = 0;
    let greenSquareSum = 0;
    for (let frameIndex = 0; frameIndex < lit.length; frameIndex++) {
      const frame = lit[frameIndex];
      if (
        Math.max(frame[offset], frame[offset + 1], frame[offset + 2]) >=
        FOIL_LIGHTING_CLIPPED_CHANNEL_LEVEL
      ) {
        clippedCounts[frameIndex]++;
        continue;
      }
      const red = Math.max(
        0,
        LINEAR_LIGHT_BY_LEVEL[frame[offset]] -
          LINEAR_LIGHT_BY_LEVEL[unlit[offset]],
      );
      const green = Math.max(
        0,
        LINEAR_LIGHT_BY_LEVEL[frame[offset + 1]] -
          LINEAR_LIGHT_BY_LEVEL[unlit[offset + 1]],
      );
      const blue = Math.max(
        0,
        LINEAR_LIGHT_BY_LEVEL[frame[offset + 2]] -
          LINEAR_LIGHT_BY_LEVEL[unlit[offset + 2]],
      );
      const light = red + green + blue;
      if (light < FOIL_LIGHTING_MIN_LED_LIGHT) continue;
      const redShare = red / light;
      const greenShare = green / light;
      litFrameCount++;
      redSum += redShare;
      greenSum += greenShare;
      redSquareSum += redShare * redShare;
      greenSquareSum += greenShare * greenShare;
    }
    if (litFrameCount < minLitFramesPerPixel) continue;
    const redVariance = redSquareSum / litFrameCount - (redSum / litFrameCount) ** 2;
    const greenVariance =
      greenSquareSum / litFrameCount - (greenSum / litFrameCount) ** 2;
    colorShifts.push(
      Math.sqrt(Math.max(0, redVariance) + Math.max(0, greenVariance)),
    );
  }

  if (facePixelCount === 0) return null;
  const glintShares = clippedCounts
    .map((count) => count / facePixelCount)
    .sort((first, second) => first - second);
  const middle = Math.floor(glintShares.length / 2);
  return {
    glintShare:
      glintShares.length % 2 === 0
        ? (glintShares[middle - 1] + glintShares[middle]) / 2
        : glintShares[middle],
    colorShift: percentile(colorShifts, FOIL_LIGHTING_COLOR_SHIFT_PERCENTILE),
  };
}

export function detectFoilFromLighting(
  litFrames: RgbaImage[],
  unlitFrame: RgbaImage,
): FoilDetection | null {
  const lightingMeasurement = measureFoilLighting(litFrames, unlitFrame);
  if (!lightingMeasurement) return null;
  const foilScore = Math.max(
    lightingMeasurement.glintShare / FOIL_LIGHTING_GLINT_SHARE_THRESHOLD,
    lightingMeasurement.colorShift / FOIL_LIGHTING_COLOR_SHIFT_THRESHOLD,
  );
  return {
    method: "lighting",
    foilScore,
    isFoilDetected: foilScore >= 1,
    lightingMeasurement,
  };
}
