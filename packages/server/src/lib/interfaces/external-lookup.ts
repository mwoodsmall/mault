import type {
  CardCondition,
  PresetExternalLookupField,
} from "@magic-vault/shared";

export interface ExternalLookupTarget {
  presetGuid: string;
  presetName: string;
  url: string;
  secret: string;
  timeoutMs: number;
  fields: PresetExternalLookupField[];
}

export interface ExternalLookupCard {
  id: string;
  name: string;
  set: string | null;
  setName: string | null;
  collectorNumber: string | null;
  rarity: string | null;
  lang: string | null;
  tcgplayerId?: string | null;
  price?: number | null;
  priceFoil?: number | null;
  priceEur?: number | null;
  priceEurFoil?: number | null;
}

export interface ExternalLookupPayloadInput {
  target: ExternalLookupTarget;
  card: ExternalLookupCard;
  gameKey: string | null;
  collection: { guid: string; name: string } | null;
  isFoil: boolean;
  foilType: string | null;
  condition: CardCondition | null;
  matchPercent: number | null;
  isTest: boolean;
}

export interface ExternalLookupHttpResult {
  status: number | null;
  body: string | null;
  error: string | null;
}
