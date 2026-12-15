import { LEDS_PER_STRIP } from "./firmware.constant";
import type {
  FoilLightingDetectionSettings,
  FoilLightingState,
} from "../interfaces/foil-lighting.interface";

export const FOIL_LIGHTING_SINGLE_LED_KEYS = [
  "led1",
  "led2",
  "led3",
  "led4",
  "led5",
  "led6",
  "led7",
  "led8",
] as const;

export const FOIL_LIGHTING_KEYS = [
  ...FOIL_LIGHTING_SINGLE_LED_KEYS,
  "allLeds",
  "noLeds",
] as const;

export const FOIL_LIGHTING_STRIP_NUMBER = 1;
export const FOIL_LIGHTING_SETTLE_MS = 700;
export const FOIL_LIGHTING_CARD_DETECTION_KEY = "allLeds";
export const FOIL_LIGHTING_CARD_WIDTH = 756;
export const FOIL_LIGHTING_CARD_HEIGHT = 1056;
export const FOIL_LIGHTING_ANALYSIS_WIDTH = 252;
export const FOIL_LIGHTING_ANALYSIS_HEIGHT = 352;
export const FOIL_LIGHTING_EDGE_MARGIN_X = 0.06;
export const FOIL_LIGHTING_EDGE_MARGIN_Y = 0.05;
export const FOIL_LIGHTING_CLIPPED_CHANNEL_LEVEL = 250;
export const FOIL_LIGHTING_GLINT_MAX_UNLIT_LEVEL = 160;
export const FOIL_LIGHTING_MIN_LED_LIGHT = 0.03;
export const FOIL_LIGHTING_COLOR_SHIFT_MIN_LIT_SHARE = 0.6;
export const FOIL_LIGHTING_COLOR_SHIFT_PERCENTILE = 0.99;
export const FOIL_LIGHTING_DETECTION_LIT_KEYS = [
  "led1",
  "led5",
  "led6",
] as const satisfies readonly (typeof FOIL_LIGHTING_SINGLE_LED_KEYS)[number][];
export const FOIL_LIGHTING_DETECTION_UNLIT_KEY: (typeof FOIL_LIGHTING_KEYS)[number] =
  "noLeds";
export const FOIL_LIGHTING_DETECTION_BRIGHTNESS = 255;
export const FOIL_LIGHTING_DETECTION_CAMERA_EXPOSURE = 156.25;
export const FOIL_LIGHTING_DETECTION_POLL_MS = 40;
export const FOIL_LIGHTING_DETECTION_MAX_SETTLE_MS = 720;
export const FOIL_LIGHTING_DETECTION_SETTLED_JITTER_SHARE = 0.25;
export const FOIL_LIGHTING_FRAME_DIFFERENCE_STRIDE = 16;
export const FOIL_LIGHTING_FRAME_DIFFERENCE_BLOCK_SIZE = 8;
export const FOIL_LIGHTING_GLINT_SHARE_THRESHOLD = 0.0006;

export const FOIL_LIGHTING_DEFAULT_DETECTION_SETTINGS: FoilLightingDetectionSettings =
  {
    litLedKeys: [...FOIL_LIGHTING_DETECTION_LIT_KEYS],
    glintShareThreshold: FOIL_LIGHTING_GLINT_SHARE_THRESHOLD,
    glintMaxUnlitLevel: FOIL_LIGHTING_GLINT_MAX_UNLIT_LEVEL,
    clippedChannelLevel: FOIL_LIGHTING_CLIPPED_CHANNEL_LEVEL,
  };
export const FOIL_LIGHTING_CALIBRATION_UNLIT_LEVELS = [
  100, 120, 140, 160, 180, 200, 220, 240,
] as const;
export const FOIL_LIGHTING_CALIBRATION_CLIPPED_LEVELS = [
  235, 240, 245, 250, 253,
] as const;
export const FOIL_LIGHTING_CALIBRATION_MIN_LIT_LEDS = 2;
export const FOIL_LIGHTING_CALIBRATION_MIN_CARDS_PER_FINISH = 3;
export const FOIL_LIGHTING_CALIBRATION_MIN_GLINT_SHARE = 0.00001;
export const FOIL_LIGHTING_CALIBRATION_LED_COUNT_PENALTY = 0.05;
export const FOIL_LIGHTING_SETTINGS_MIN_LEVEL = 1;
export const FOIL_LIGHTING_SETTINGS_MAX_UNLIT_LEVEL = 256;
export const FOIL_LIGHTING_SETTINGS_MAX_CLIPPED_LEVEL = 255;
export const FOIL_LIGHTING_CALIBRATION_CAMERA_EXPOSURES = [
  156.25, 312.5, 625,
] as const;
export const FOIL_LIGHTING_SETTINGS_MAX_CAMERA_EXPOSURE = 10000;

const ledsLitWhere = (isLit: (ledIndex: number) => boolean): boolean[] =>
  Array.from({ length: LEDS_PER_STRIP }, (_, ledIndex) => isLit(ledIndex));

export const FOIL_LIGHTING_STATES: readonly FoilLightingState[] = [
  ...FOIL_LIGHTING_SINGLE_LED_KEYS.map((key, litLedIndex) => ({
    key,
    isLedLit: ledsLitWhere((ledIndex) => ledIndex === litLedIndex),
  })),
  { key: "allLeds", isLedLit: ledsLitWhere(() => true) },
  { key: "noLeds", isLedLit: ledsLitWhere(() => false) },
];
