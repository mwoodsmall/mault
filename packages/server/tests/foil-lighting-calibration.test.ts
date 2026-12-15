import assert from "node:assert/strict";
import { test } from "node:test";
import {
  FOIL_LIGHTING_ANALYSIS_HEIGHT,
  FOIL_LIGHTING_ANALYSIS_WIDTH,
  FOIL_LIGHTING_DEFAULT_DETECTION_SETTINGS,
  FOIL_LIGHTING_SINGLE_LED_KEYS,
  detectFoilFromLighting,
  evaluateFoilLightingSettings,
  foilLightingCardProfile,
  foilLightingDetectionCameraExposure,
  foilLightingDetectionSettingsSchema,
  foilLightingGlintShare,
  optimizeFoilLightingSettings,
  type FoilLightingCalibrationSample,
  type RgbaImage,
} from "@magic-vault/shared";

type Rgb = [number, number, number];

function cardImage(background: Rgb, patch?: { size: number; color: Rgb }): RgbaImage {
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
const WHITE: Rgb = [255, 255, 255];

function profileWithGlints(glintSizeByLedNumber: Record<number, number>) {
  const frames = FOIL_LIGHTING_SINGLE_LED_KEYS.map((_, ledIndex) => {
    const size = glintSizeByLedNumber[ledIndex + 1];
    return size ? cardImage([130, 120, 110], { size, color: WHITE }) : PLAIN_LIT;
  });
  const profile = foilLightingCardProfile(frames, UNLIT);
  assert.ok(profile);
  return profile;
}

const EXPOSURE = 156.25;

function sampleAt(
  isFoil: boolean,
  glintSizeByLedNumber: Record<number, number>,
): FoilLightingCalibrationSample {
  return {
    isFoil,
    profilesByCameraExposure: [
      { cameraExposure: EXPOSURE, profile: profileWithGlints(glintSizeByLedNumber) },
    ],
  };
}

test("the card profile counts the same glints as the detection", () => {
  const frames = FOIL_LIGHTING_SINGLE_LED_KEYS.map((_, ledIndex) =>
    ledIndex === 4 ? cardImage([130, 120, 110], { size: 20, color: WHITE }) : PLAIN_LIT,
  );
  const profile = foilLightingCardProfile(frames, UNLIT);
  assert.ok(profile);
  const settings = FOIL_LIGHTING_DEFAULT_DETECTION_SETTINGS;
  const detection = detectFoilFromLighting(
    settings.litLedKeys.map((key) => frames[FOIL_LIGHTING_SINGLE_LED_KEYS.indexOf(key)]),
    UNLIT,
    settings,
  );
  assert.equal(
    foilLightingGlintShare(profile, settings),
    detection?.lightingMeasurement?.glintShare,
  );
});

test("glints over a pale unlit area count only above its unlit level", () => {
  const paleUnlit = cardImage([12, 12, 12], { size: 20, color: [190, 190, 190] });
  const frames = FOIL_LIGHTING_SINGLE_LED_KEYS.map(() =>
    cardImage([130, 120, 110], { size: 20, color: WHITE }),
  );
  const profile = foilLightingCardProfile(frames, paleUnlit);
  assert.ok(profile);
  const share = (glintMaxUnlitLevel: number) =>
    foilLightingGlintShare(profile, {
      ...FOIL_LIGHTING_DEFAULT_DETECTION_SETTINGS,
      glintMaxUnlitLevel,
    });
  assert.equal(share(180), 0);
  assert.ok((share(200) ?? 0) > 0);
});

test("settings off the calibration grid cannot be evaluated from a profile", () => {
  const profile = profileWithGlints({});
  assert.equal(
    foilLightingGlintShare(profile, {
      ...FOIL_LIGHTING_DEFAULT_DETECTION_SETTINGS,
      glintMaxUnlitLevel: 161,
    }),
    null,
  );
});

test("the optimizer picks the LEDs that separate foil from glossy non-foil cards", () => {
  const samples: FoilLightingCalibrationSample[] = [
    ...[10, 12, 14, 16].map((size) => sampleAt(true, { 2: size, 3: size })),
    ...[0, 2, 4, 6].map((size) =>
      sampleAt(false, size ? { 7: 30, 8: 30, 2: size } : { 7: 30 }),
    ),
  ];
  const result = optimizeFoilLightingSettings(samples);
  assert.ok(result);
  assert.equal(result.evaluation.missedFoilCount, 0);
  assert.equal(result.evaluation.falseFoilCount, 0);
  assert.ok(!result.settings.litLedKeys.includes("led7"));
  assert.ok(!result.settings.litLedKeys.includes("led8"));
  assert.ok(
    result.settings.litLedKeys.includes("led2") ||
      result.settings.litLedKeys.includes("led3"),
  );
  assert.ok(
    result.evaluation.lowestFoilGlintShare > result.settings.glintShareThreshold,
  );
  assert.ok(
    result.evaluation.highestNonFoilGlintShare < result.settings.glintShareThreshold,
  );
  assert.equal(result.settings.cameraExposure, EXPOSURE);
  assert.ok(foilLightingDetectionSettingsSchema.safeParse(result.settings).success);
});

test("the optimizer picks the camera exposure where the stacks separate", () => {
  const sampleOverExposures = (
    isFoil: boolean,
    glintsByExposure: Record<number, Record<number, number>>,
  ): FoilLightingCalibrationSample => ({
    isFoil,
    profilesByCameraExposure: Object.entries(glintsByExposure).map(
      ([cameraExposure, glints]) => ({
        cameraExposure: Number(cameraExposure),
        profile: profileWithGlints(glints),
      }),
    ),
  });
  const samples = [
    ...[10, 12, 14].map((size) =>
      sampleOverExposures(true, { 156.25: {}, 625: { 1: size, 5: size } }),
    ),
    ...[0, 1, 2].map(() =>
      sampleOverExposures(false, { 156.25: {}, 625: {} }),
    ),
  ];
  const result = optimizeFoilLightingSettings(samples);
  assert.ok(result);
  assert.equal(result.settings.cameraExposure, 625);
  assert.equal(result.evaluation.missedFoilCount, 0);
  assert.deepEqual(
    evaluateFoilLightingSettings(samples, result.settings, 156.25)?.missedFoilCount,
    3,
  );
  assert.equal(
    evaluateFoilLightingSettings(samples, result.settings, 312.5),
    null,
  );
});

test("the detection exposure is the saved one, else the scan exposure capped", () => {
  const settings = FOIL_LIGHTING_DEFAULT_DETECTION_SETTINGS;
  assert.equal(foilLightingDetectionCameraExposure(null, 400), 156.25);
  assert.equal(foilLightingDetectionCameraExposure(settings, 100), 100);
  assert.equal(
    foilLightingDetectionCameraExposure({ ...settings, cameraExposure: 625 }, 100),
    625,
  );
});

test("the optimizer needs enough cards of each kind", () => {
  const samples: FoilLightingCalibrationSample[] = [
    sampleAt(true, { 1: 12 }),
    sampleAt(false, {}),
  ];
  assert.equal(optimizeFoilLightingSettings(samples), null);
});

test("evaluation counts missed foil and false foil cards", () => {
  const samples: FoilLightingCalibrationSample[] = [
    sampleAt(true, { 1: 20 }),
    sampleAt(true, {}),
    sampleAt(false, { 5: 20 }),
  ];
  assert.deepEqual(
    evaluateFoilLightingSettings(
      samples,
      FOIL_LIGHTING_DEFAULT_DETECTION_SETTINGS,
      EXPOSURE,
    ),
    {
      foilCardCount: 2,
      nonFoilCardCount: 1,
      missedFoilCount: 1,
      falseFoilCount: 1,
      lowestFoilGlintShare: 0,
      highestNonFoilGlintShare:
        foilLightingGlintShare(
          samples[2].profilesByCameraExposure[0].profile,
          FOIL_LIGHTING_DEFAULT_DETECTION_SETTINGS,
        ),
    },
  );
});

test("stored settings need at least two distinct LEDs", () => {
  const settings = FOIL_LIGHTING_DEFAULT_DETECTION_SETTINGS;
  assert.equal(
    foilLightingDetectionSettingsSchema.safeParse({ ...settings, litLedKeys: ["led1"] })
      .success,
    false,
  );
  assert.equal(
    foilLightingDetectionSettingsSchema.safeParse({
      ...settings,
      litLedKeys: ["led1", "led1"],
    }).success,
    false,
  );
  assert.equal(foilLightingDetectionSettingsSchema.safeParse(settings).success, true);
});
