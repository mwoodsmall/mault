import assert from "node:assert/strict";
import { test } from "node:test";
import {
  FOIL_LIGHTING_ANALYSIS_HEIGHT,
  FOIL_LIGHTING_ANALYSIS_WIDTH,
  detectFoilFromLighting,
  measureFoilLighting,
  type RgbaImage,
} from "@magic-vault/shared";

type Rgb = [number, number, number];

function cardImage(
  background: Rgb,
  patch?: { size: number; color: Rgb },
): RgbaImage {
  const width = FOIL_LIGHTING_ANALYSIS_WIDTH;
  const height = FOIL_LIGHTING_ANALYSIS_HEIGHT;
  const data = new Uint8ClampedArray(width * height * 4);
  const patchLeft = Math.floor(width / 2);
  const patchTop = Math.floor(height / 2);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const isInPatch =
        patch !== undefined &&
        x >= patchLeft &&
        x < patchLeft + patch.size &&
        y >= patchTop &&
        y < patchTop + patch.size;
      const [red, green, blue] = isInPatch ? patch.color : background;
      data.set([red, green, blue, 255], (y * width + x) * 4);
    }
  }
  return { width, height, data };
}

const UNLIT = cardImage([12, 12, 12]);
const PLAIN_LIT = cardImage([130, 120, 110]);

test("a card that looks the same under every LED is not foil", () => {
  const detection = detectFoilFromLighting(
    [PLAIN_LIT, PLAIN_LIT, PLAIN_LIT, PLAIN_LIT],
    UNLIT,
  );
  assert.equal(detection?.method, "lighting");
  assert.equal(detection?.isFoilDetected, false);
  assert.equal(detection?.lightingMeasurement?.glintShare, 0);
  assert.equal(detection?.lightingMeasurement?.colorShift, 0);
});

test("blown-out glints under the single LEDs mark the card foil", () => {
  const glinting = cardImage([130, 120, 110], {
    size: 48,
    color: [255, 255, 255],
  });
  const detection = detectFoilFromLighting(
    [glinting, glinting, glinting, glinting],
    UNLIT,
  );
  assert.equal(detection?.isFoilDetected, true);
  assert.ok((detection?.lightingMeasurement?.glintShare ?? 0) > 0.0145);
});

test("a pale area that room light already lit brightly is not a glint", () => {
  const paleUnlit = cardImage([12, 12, 12], {
    size: 40,
    color: [225, 222, 215],
  });
  const paleBlownOut = cardImage([130, 120, 110], {
    size: 40,
    color: [255, 255, 255],
  });
  const detection = detectFoilFromLighting(
    [paleBlownOut, paleBlownOut, paleBlownOut, paleBlownOut],
    paleUnlit,
  );
  assert.equal(detection?.lightingMeasurement?.glintShare, 0);
  assert.equal(detection?.isFoilDetected, false);
});

test("a glint under a single LED marks the card foil", () => {
  const glinting = cardImage([130, 120, 110], {
    size: 24,
    color: [255, 255, 255],
  });
  const detection = detectFoilFromLighting(
    [glinting, PLAIN_LIT, PLAIN_LIT],
    UNLIT,
  );
  assert.equal(detection?.isFoilDetected, true);
});

test("color that changes from LED to LED is measured but does not mark the card foil", () => {
  const patchColors: Rgb[] = [
    [220, 40, 40],
    [40, 220, 40],
    [40, 40, 220],
    [220, 220, 40],
  ];
  const detection = detectFoilFromLighting(
    patchColors.map((color) => cardImage([130, 120, 110], { size: 60, color })),
    UNLIT,
  );
  assert.equal(detection?.isFoilDetected, false);
  assert.equal(detection?.lightingMeasurement?.glintShare, 0);
  assert.ok((detection?.lightingMeasurement?.colorShift ?? 0) > 0.2);
});

test("larger card images are averaged down before measuring", () => {
  const width = FOIL_LIGHTING_ANALYSIS_WIDTH * 3;
  const height = FOIL_LIGHTING_ANALYSIS_HEIGHT * 3;
  const large = (level: number): RgbaImage => ({
    width,
    height,
    data: new Uint8ClampedArray(width * height * 4).fill(level),
  });
  assert.deepEqual(measureFoilLighting([large(140), large(140)], large(10)), {
    glintShare: 0,
    colorShift: 0,
  });
});

test("one lit frame cannot be measured", () => {
  assert.equal(detectFoilFromLighting([PLAIN_LIT], UNLIT), null);
});
