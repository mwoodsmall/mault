import {
  FOIL_LIGHTING_CALIBRATION_CLIPPED_LEVELS,
  FOIL_LIGHTING_CALIBRATION_LED_COUNT_PENALTY,
  FOIL_LIGHTING_CALIBRATION_MIN_CARDS_PER_FINISH,
  FOIL_LIGHTING_CALIBRATION_MIN_GLINT_SHARE,
  FOIL_LIGHTING_CALIBRATION_MIN_LIT_LEDS,
  FOIL_LIGHTING_CALIBRATION_UNLIT_LEVELS,
  FOIL_LIGHTING_DETECTION_CAMERA_EXPOSURE,
  FOIL_LIGHTING_SINGLE_LED_KEYS,
} from "./constants/foil-lighting.constant";
import type {
  FoilLightingCalibrationResult,
  FoilLightingCalibrationSample,
  FoilLightingCardProfile,
  FoilLightingDetectionSettings,
  FoilLightingSettingsEvaluation,
  FoilLightingSingleLedKey,
} from "./interfaces/foil-lighting.interface";

interface ThresholdSplit {
  threshold: number;
  errorRate: number;
  logMargin: number;
}

const UNLIT_LEVELS: readonly number[] = FOIL_LIGHTING_CALIBRATION_UNLIT_LEVELS;
const CLIPPED_LEVELS: readonly number[] = FOIL_LIGHTING_CALIBRATION_CLIPPED_LEVELS;

function glintShareAt(
  profile: FoilLightingCardProfile,
  ledIndexes: number[],
  unlitLevelIndex: number,
  clippedLevelIndex: number,
): number {
  let glintCount = 0;
  for (const ledIndex of ledIndexes) {
    glintCount = Math.max(
      glintCount,
      profile.glintCountsByLed[ledIndex]?.[unlitLevelIndex]?.[clippedLevelIndex] ?? 0,
    );
  }
  return glintCount / profile.facePixelCount;
}

function ledIndexesOf(keys: readonly FoilLightingSingleLedKey[]): number[] {
  return keys.map((key) => FOIL_LIGHTING_SINGLE_LED_KEYS.indexOf(key));
}

export function foilLightingGlintShare(
  profile: FoilLightingCardProfile,
  settings: FoilLightingDetectionSettings,
): number | null {
  const unlitLevelIndex = UNLIT_LEVELS.indexOf(settings.glintMaxUnlitLevel);
  const clippedLevelIndex = CLIPPED_LEVELS.indexOf(settings.clippedChannelLevel);
  if (unlitLevelIndex < 0 || clippedLevelIndex < 0) return null;
  return glintShareAt(
    profile,
    ledIndexesOf(settings.litLedKeys),
    unlitLevelIndex,
    clippedLevelIndex,
  );
}

export function foilLightingDetectionCameraExposure(
  settings: FoilLightingDetectionSettings | null | undefined,
  scanCameraExposure: number,
): number {
  return (
    settings?.cameraExposure ??
    Math.min(scanCameraExposure, FOIL_LIGHTING_DETECTION_CAMERA_EXPOSURE)
  );
}

function profileAtCameraExposure(
  sample: FoilLightingCalibrationSample,
  cameraExposure: number,
): FoilLightingCardProfile | null {
  return (
    sample.profilesByCameraExposure.find(
      (entry) => entry.cameraExposure === cameraExposure,
    )?.profile ?? null
  );
}

function cameraExposuresMeasuredForEverySample(
  samples: FoilLightingCalibrationSample[],
): number[] {
  const [first, ...rest] = samples;
  if (!first) return [];
  return first.profilesByCameraExposure
    .map((entry) => entry.cameraExposure)
    .filter((cameraExposure) =>
      rest.every((sample) => profileAtCameraExposure(sample, cameraExposure)),
    )
    .sort((lower, higher) => lower - higher);
}

export function evaluateFoilLightingSettings(
  samples: FoilLightingCalibrationSample[],
  settings: FoilLightingDetectionSettings,
  cameraExposure: number,
): FoilLightingSettingsEvaluation | null {
  const evaluation: FoilLightingSettingsEvaluation = {
    foilCardCount: 0,
    nonFoilCardCount: 0,
    missedFoilCount: 0,
    falseFoilCount: 0,
    lowestFoilGlintShare: Number.POSITIVE_INFINITY,
    highestNonFoilGlintShare: 0,
  };
  for (const sample of samples) {
    const profile = profileAtCameraExposure(sample, cameraExposure);
    if (!profile) return null;
    const glintShare = foilLightingGlintShare(profile, settings);
    if (glintShare === null) return null;
    const isDetectedFoil = glintShare >= settings.glintShareThreshold;
    if (sample.isFoil) {
      evaluation.foilCardCount++;
      if (!isDetectedFoil) evaluation.missedFoilCount++;
      evaluation.lowestFoilGlintShare = Math.min(
        evaluation.lowestFoilGlintShare,
        glintShare,
      );
    } else {
      evaluation.nonFoilCardCount++;
      if (isDetectedFoil) evaluation.falseFoilCount++;
      evaluation.highestNonFoilGlintShare = Math.max(
        evaluation.highestNonFoilGlintShare,
        glintShare,
      );
    }
  }
  if (evaluation.foilCardCount === 0) evaluation.lowestFoilGlintShare = 0;
  return evaluation;
}

function bestThresholdSplit(
  foilShares: number[],
  nonFoilShares: number[],
): ThresholdSplit | null {
  const entries = [
    ...foilShares.map((share) => ({ share, isFoil: true })),
    ...nonFoilShares.map((share) => ({ share, isFoil: false })),
  ].sort((first, second) => first.share - second.share);
  let best: ThresholdSplit | null = null;
  let foilsAtOrBelow = 0;
  let nonFoilsAtOrBelow = 0;
  for (let index = 0; index < entries.length - 1; index++) {
    if (entries[index].isFoil) foilsAtOrBelow++;
    else nonFoilsAtOrBelow++;
    const lower = entries[index].share;
    const upper = entries[index + 1].share;
    if (upper <= lower) continue;
    const flooredLower =
      lower > 0
        ? lower
        : Math.min(FOIL_LIGHTING_CALIBRATION_MIN_GLINT_SHARE, upper / 2);
    const errorRate =
      foilsAtOrBelow / foilShares.length +
      (nonFoilShares.length - nonFoilsAtOrBelow) / nonFoilShares.length;
    const logMargin = Math.log(upper / flooredLower);
    if (
      !best ||
      errorRate < best.errorRate ||
      (errorRate === best.errorRate && logMargin > best.logMargin)
    ) {
      best = {
        threshold: Math.sqrt(flooredLower * upper),
        errorRate,
        logMargin,
      };
    }
  }
  return best;
}

function ledKeySubsets(): FoilLightingSingleLedKey[][] {
  const subsets: FoilLightingSingleLedKey[][] = [];
  for (let mask = 1; mask < 1 << FOIL_LIGHTING_SINGLE_LED_KEYS.length; mask++) {
    const keys = FOIL_LIGHTING_SINGLE_LED_KEYS.filter(
      (_, ledIndex) => (mask & (1 << ledIndex)) !== 0,
    );
    if (keys.length >= FOIL_LIGHTING_CALIBRATION_MIN_LIT_LEDS) subsets.push(keys);
  }
  return subsets;
}

interface SettingsCandidate {
  settings: FoilLightingDetectionSettings;
  errorRate: number;
  score: number;
}

function isBetterCandidate(
  candidate: SettingsCandidate,
  best: SettingsCandidate | null,
): boolean {
  return (
    !best ||
    candidate.errorRate < best.errorRate ||
    (candidate.errorRate === best.errorRate && candidate.score > best.score)
  );
}

function bestCandidateAtCameraExposure(
  foilProfiles: FoilLightingCardProfile[],
  nonFoilProfiles: FoilLightingCardProfile[],
  cameraExposure: number,
): SettingsCandidate | null {
  let best: SettingsCandidate | null = null;
  const subsets = ledKeySubsets().map((keys) => ({
    keys,
    ledIndexes: ledIndexesOf(keys),
  }));
  for (let unlitLevelIndex = 0; unlitLevelIndex < UNLIT_LEVELS.length; unlitLevelIndex++) {
    for (
      let clippedLevelIndex = 0;
      clippedLevelIndex < CLIPPED_LEVELS.length;
      clippedLevelIndex++
    ) {
      for (const { keys, ledIndexes } of subsets) {
        const shareOf = (profile: FoilLightingCardProfile) =>
          glintShareAt(profile, ledIndexes, unlitLevelIndex, clippedLevelIndex);
        const split = bestThresholdSplit(
          foilProfiles.map(shareOf),
          nonFoilProfiles.map(shareOf),
        );
        if (!split) continue;
        const candidate: SettingsCandidate = {
          settings: {
            litLedKeys: keys,
            glintShareThreshold: split.threshold,
            glintMaxUnlitLevel: UNLIT_LEVELS[unlitLevelIndex],
            clippedChannelLevel: CLIPPED_LEVELS[clippedLevelIndex],
            cameraExposure,
          },
          errorRate: split.errorRate,
          score:
            split.logMargin -
            FOIL_LIGHTING_CALIBRATION_LED_COUNT_PENALTY * keys.length,
        };
        if (isBetterCandidate(candidate, best)) best = candidate;
      }
    }
  }
  return best;
}

export function optimizeFoilLightingSettings(
  samples: FoilLightingCalibrationSample[],
): FoilLightingCalibrationResult | null {
  const foilSamples = samples.filter((sample) => sample.isFoil);
  const nonFoilSamples = samples.filter((sample) => !sample.isFoil);
  if (
    foilSamples.length < FOIL_LIGHTING_CALIBRATION_MIN_CARDS_PER_FINISH ||
    nonFoilSamples.length < FOIL_LIGHTING_CALIBRATION_MIN_CARDS_PER_FINISH
  )
    return null;

  let best: SettingsCandidate | null = null;
  for (const cameraExposure of cameraExposuresMeasuredForEverySample(samples)) {
    const profilesAt = (finishSamples: FoilLightingCalibrationSample[]) =>
      finishSamples.flatMap(
        (sample) => profileAtCameraExposure(sample, cameraExposure) ?? [],
      );
    const candidate = bestCandidateAtCameraExposure(
      profilesAt(foilSamples),
      profilesAt(nonFoilSamples),
      cameraExposure,
    );
    if (candidate && isBetterCandidate(candidate, best)) best = candidate;
  }
  if (!best) return null;
  const evaluation = evaluateFoilLightingSettings(
    samples,
    best.settings,
    best.settings.cameraExposure ?? FOIL_LIGHTING_DETECTION_CAMERA_EXPOSURE,
  );
  return evaluation ? { settings: best.settings, evaluation } : null;
}