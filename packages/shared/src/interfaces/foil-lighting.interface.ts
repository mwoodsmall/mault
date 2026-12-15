import type {
  FOIL_LIGHTING_KEYS,
  FOIL_LIGHTING_SINGLE_LED_KEYS,
} from "../constants/foil-lighting.constant";

export type FoilLightingKey = (typeof FOIL_LIGHTING_KEYS)[number];
export type FoilLightingSingleLedKey =
  (typeof FOIL_LIGHTING_SINGLE_LED_KEYS)[number];

export interface FoilLightingDetectionSettings {
  litLedKeys: FoilLightingSingleLedKey[];
  glintShareThreshold: number;
  glintMaxUnlitLevel: number;
  clippedChannelLevel: number;
  cameraExposure?: number;
}

export type FoilLightingPixelLevels = Pick<
  FoilLightingDetectionSettings,
  "glintMaxUnlitLevel" | "clippedChannelLevel"
>;

export interface FoilLightingCardProfile {
  facePixelCount: number;
  glintCountsByLed: number[][][];
}

export interface FoilLightingExposureProfile {
  cameraExposure: number;
  profile: FoilLightingCardProfile;
}

export interface FoilLightingCalibrationSample {
  isFoil: boolean;
  profilesByCameraExposure: FoilLightingExposureProfile[];
}

export interface FoilLightingSettingsEvaluation {
  foilCardCount: number;
  nonFoilCardCount: number;
  missedFoilCount: number;
  falseFoilCount: number;
  lowestFoilGlintShare: number;
  highestNonFoilGlintShare: number;
}

export interface FoilLightingCalibrationResult {
  settings: FoilLightingDetectionSettings;
  evaluation: FoilLightingSettingsEvaluation;
}

export interface FoilLightingMeasurement {
  glintShare: number;
  colorShift: number;
}

export interface FoilLightingState {
  key: FoilLightingKey;
  isLedLit: readonly boolean[];
}
