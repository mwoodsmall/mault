import type { FOIL_LIGHTING_KEYS } from "../constants/foil-lighting.constant";

export type FoilLightingKey = (typeof FOIL_LIGHTING_KEYS)[number];

export interface FoilLightingMeasurement {
  glintShare: number;
  colorShift: number;
}

export interface FoilLightingState {
  key: FoilLightingKey;
  isLedLit: readonly boolean[];
}
