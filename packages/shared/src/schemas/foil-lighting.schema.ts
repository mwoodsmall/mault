import { z } from "zod";
import {
  FOIL_LIGHTING_CALIBRATION_MIN_LIT_LEDS,
  FOIL_LIGHTING_SETTINGS_MAX_CAMERA_EXPOSURE,
  FOIL_LIGHTING_SETTINGS_MAX_CLIPPED_LEVEL,
  FOIL_LIGHTING_SETTINGS_MAX_UNLIT_LEVEL,
  FOIL_LIGHTING_SETTINGS_MIN_LEVEL,
  FOIL_LIGHTING_SINGLE_LED_KEYS,
} from "../constants/foil-lighting.constant";

export const foilLightingDetectionSettingsSchema = z.object({
  litLedKeys: z
    .array(z.enum(FOIL_LIGHTING_SINGLE_LED_KEYS))
    .min(FOIL_LIGHTING_CALIBRATION_MIN_LIT_LEDS)
    .max(FOIL_LIGHTING_SINGLE_LED_KEYS.length)
    .refine((keys) => new Set(keys).size === keys.length),
  glintShareThreshold: z.number().positive().max(1),
  glintMaxUnlitLevel: z
    .number()
    .int()
    .min(FOIL_LIGHTING_SETTINGS_MIN_LEVEL)
    .max(FOIL_LIGHTING_SETTINGS_MAX_UNLIT_LEVEL),
  clippedChannelLevel: z
    .number()
    .int()
    .min(FOIL_LIGHTING_SETTINGS_MIN_LEVEL)
    .max(FOIL_LIGHTING_SETTINGS_MAX_CLIPPED_LEVEL),
  cameraExposure: z
    .number()
    .positive()
    .max(FOIL_LIGHTING_SETTINGS_MAX_CAMERA_EXPOSURE)
    .optional(),
});
