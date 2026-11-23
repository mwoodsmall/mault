import type { OrgRole } from "@magic-vault/shared";

export const EXTERNAL_LOOKUP_MANAGER_ROLES: OrgRole[] = ["owner", "admin"];
export const EXTERNAL_LOOKUP_SECRET_RANDOM_BYTES = 32;
export const EXTERNAL_LOOKUP_USER_AGENT = "Mault-Scan-Lookup/1";
export const EXTERNAL_LOOKUP_RESPONSE_MAX_BYTES = 65_536;
export const EXTERNAL_LOOKUP_ERROR_MAX_LENGTH = 300;
export const EXTERNAL_LOOKUP_MANAGER_MESSAGE =
  "Only organization owners and admins can change a preset's external data.";
export const EXTERNAL_LOOKUP_URL_MESSAGE = "Enter a public https:// URL.";
export const EXTERNAL_LOOKUP_NOT_CONFIGURED_MESSAGE =
  "This preset has no external data lookup.";

export const EXTERNAL_LOOKUP_SAMPLE_CARD = {
  id: "sample-card",
  name: "Sample card",
  set: "SMP",
  setName: "Sample set",
  collectorNumber: "1",
  rarity: "rare",
  lang: "en",
};
