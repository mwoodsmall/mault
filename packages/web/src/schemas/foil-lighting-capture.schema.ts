import {
  FOIL_LIGHTING_CARD_FINISHES,
  FOIL_LIGHTING_NOTE_MAX_LENGTH,
} from "@/lib/constants/calibration";
import { z } from "zod";

export const foilLightingCaptureSchema = z.object({
  cardFinish: z.enum(FOIL_LIGHTING_CARD_FINISHES),
  note: z.string().trim().max(FOIL_LIGHTING_NOTE_MAX_LENGTH),
});

export type FoilLightingCaptureFormValues = z.infer<
  typeof foilLightingCaptureSchema
>;
