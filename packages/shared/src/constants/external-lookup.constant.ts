export const EXTERNAL_LOOKUP_FIELD_TYPES = ["text", "number"] as const;
export const EXTERNAL_LOOKUP_STATUSES = ["ok", "failed"] as const;

export const EXTERNAL_LOOKUP_FIELDS_MAX = 20;
export const EXTERNAL_LOOKUP_FIELD_KEY_PATTERN = /^[A-Za-z][A-Za-z0-9_]*$/;
export const EXTERNAL_LOOKUP_FIELD_KEY_MAX_LENGTH = 40;
export const EXTERNAL_LOOKUP_FIELD_LABEL_MAX_LENGTH = 40;
export const EXTERNAL_LOOKUP_TEXT_VALUE_MAX_LENGTH = 200;
export const EXTERNAL_LOOKUP_LIST_VALUE_SEPARATOR = ", ";

export const EXTERNAL_LOOKUP_URL_MAX_LENGTH = 2048;
export const EXTERNAL_LOOKUP_FORM_URL_PATTERN = /^https?:\/\/\S+$/;

export const EXTERNAL_LOOKUP_TIMEOUT_MS_MIN = 200;
export const EXTERNAL_LOOKUP_TIMEOUT_MS_MAX = 2000;
export const EXTERNAL_LOOKUP_TIMEOUT_MS_DEFAULT = 1000;

export const EXTERNAL_LOOKUP_SECRET_PREFIX = "lksec_";
export const EXTERNAL_LOOKUP_REQUEST_OBJECT = "scan_lookup";

export const EXTERNAL_LOOKUP_RULE_FIELD_PREFIX = "$external.";
export const EXTERNAL_LOOKUP_RULE_PATH = "external";
export const EXTERNAL_LOOKUP_STATUS_RULE_PATH = "externalLookupStatus";

export const DEFAULT_EXTERNAL_LOOKUP_LABELS = {
  status: "External data status",
  statusOk: "Received",
  statusFailed: "Failed",
};
