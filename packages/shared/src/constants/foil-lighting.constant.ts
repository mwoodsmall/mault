import { LEDS_PER_STRIP } from "./firmware.constant";
import type { FoilLightingState } from "../interfaces/foil-lighting.interface";

export const FOIL_LIGHTING_KEYS = [
  "firstHalf",
  "secondHalf",
  "allLeds",
  "noLeds",
] as const;

export const FOIL_LIGHTING_STRIP_NUMBER = 1;
export const FOIL_LIGHTING_SETTLE_MS = 700;

const isInFirstHalf = (ledIndex: number) => ledIndex < LEDS_PER_STRIP / 2;
const ledsLitWhere = (isLit: (ledIndex: number) => boolean): boolean[] =>
  Array.from({ length: LEDS_PER_STRIP }, (_, ledIndex) => isLit(ledIndex));

export const FOIL_LIGHTING_STATES: readonly FoilLightingState[] = [
  { key: "firstHalf", isLedLit: ledsLitWhere(isInFirstHalf) },
  {
    key: "secondHalf",
    isLedLit: ledsLitWhere((ledIndex) => !isInFirstHalf(ledIndex)),
  },
  { key: "allLeds", isLedLit: ledsLitWhere(() => true) },
  { key: "noLeds", isLedLit: ledsLitWhere(() => false) },
];
