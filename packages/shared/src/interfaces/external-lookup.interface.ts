import type {
  EXTERNAL_LOOKUP_FIELD_TYPES,
  EXTERNAL_LOOKUP_STATUSES,
} from "../constants/external-lookup.constant";
import type { CardCondition } from "./card-condition.interface";

export type ExternalLookupFieldType =
  (typeof EXTERNAL_LOOKUP_FIELD_TYPES)[number];

export type ExternalLookupStatus = (typeof EXTERNAL_LOOKUP_STATUSES)[number];

export interface PresetExternalLookupField {
  key: string;
  label: string;
  type: ExternalLookupFieldType;
}

export interface PresetExternalLookup {
  url: string;
  timeoutMs: number;
  fields: PresetExternalLookupField[];
}

export type ExternalLookupFieldValues = Record<string, string | number>;

export interface ExternalLookupResult {
  status: ExternalLookupStatus;
  fields: ExternalLookupFieldValues;
}

export interface ExternalLookupResponse extends ExternalLookupResult {
  httpStatus: number | null;
  error: string | null;
}

export interface ExternalLookupScanRequest {
  cardId?: string;
  gameKey?: string | null;
  lang?: string | null;
  collectionGuid?: string | null;
  isFoil: boolean;
  foilType: string | null;
  condition?: CardCondition | null;
  matchPercent: number | null;
}

export interface ExternalLookupScanState {
  gameKey?: string | null;
  lang?: string | null;
  collectionGuid?: string | null;
  sessionFoilType: string | null;
  condition?: CardCondition | null;
}

export interface ExternalLookupLabels {
  status: string;
  statusOk: string;
  statusFailed: string;
}

export interface SavedPresetExternalLookup {
  secret: string | null;
}
