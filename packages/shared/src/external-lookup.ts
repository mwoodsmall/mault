import {
  DEFAULT_EXTERNAL_LOOKUP_LABELS,
  EXTERNAL_LOOKUP_FIELD_KEY_MAX_LENGTH,
  EXTERNAL_LOOKUP_FIELD_KEY_PATTERN,
  EXTERNAL_LOOKUP_FIELD_LABEL_MAX_LENGTH,
  EXTERNAL_LOOKUP_FIELD_TYPES,
  EXTERNAL_LOOKUP_FIELDS_MAX,
  EXTERNAL_LOOKUP_LIST_VALUE_SEPARATOR,
  EXTERNAL_LOOKUP_RULE_FIELD_PREFIX,
  EXTERNAL_LOOKUP_RULE_PATH,
  EXTERNAL_LOOKUP_STATUS_RULE_PATH,
  EXTERNAL_LOOKUP_STATUSES,
  EXTERNAL_LOOKUP_TEXT_VALUE_MAX_LENGTH,
  EXTERNAL_LOOKUP_TIMEOUT_MS_DEFAULT,
  EXTERNAL_LOOKUP_TIMEOUT_MS_MAX,
  EXTERNAL_LOOKUP_TIMEOUT_MS_MIN,
} from "./constants/external-lookup.constant";
import { DEFAULT_OPERATORS_BY_FIELD_TYPE } from "./constants/games.constant";
import {
  SCAN_RULE_EXTERNAL_LOOKUP_STATUS_FIELD,
  SCAN_RULE_FOIL_OPERATORS,
  SCAN_RULE_ROOT,
} from "./constants/scan-rule-fields.constant";
import type { PlayingCardWithDistance } from "./interfaces/card.interface";
import type {
  ExternalLookupFieldType,
  ExternalLookupFieldValues,
  ExternalLookupLabels,
  ExternalLookupResult,
  ExternalLookupScanRequest,
  ExternalLookupScanState,
  ExternalLookupStatus,
  PresetExternalLookup,
  PresetExternalLookupField,
} from "./interfaces/external-lookup.interface";
import type { FieldMeta } from "./interfaces/sort-bins.interface";
import { cardMatchPercent } from "./scan-rule-fields";

export function externalLookupRuleField(fieldKey: string): string {
  return `${EXTERNAL_LOOKUP_RULE_FIELD_PREFIX}${fieldKey}`;
}

export function failedExternalLookup(): ExternalLookupResult {
  return { status: "failed", fields: {} };
}

export function toPresetExternalLookupFields(
  value: unknown,
): PresetExternalLookupField[] {
  if (!Array.isArray(value)) return [];
  const fields: PresetExternalLookupField[] = [];
  const taken = new Set<string>();
  for (const entry of value) {
    if (fields.length >= EXTERNAL_LOOKUP_FIELDS_MAX) break;
    if (!entry || typeof entry !== "object") continue;
    const { key, label, type } = entry as Record<string, unknown>;
    if (
      typeof key !== "string" ||
      key.length > EXTERNAL_LOOKUP_FIELD_KEY_MAX_LENGTH ||
      !EXTERNAL_LOOKUP_FIELD_KEY_PATTERN.test(key) ||
      taken.has(key)
    ) {
      continue;
    }
    if (
      !(EXTERNAL_LOOKUP_FIELD_TYPES as readonly unknown[]).includes(type)
    ) {
      continue;
    }
    const trimmedLabel = typeof label === "string" ? label.trim() : "";
    taken.add(key);
    fields.push({
      key,
      label:
        trimmedLabel.slice(0, EXTERNAL_LOOKUP_FIELD_LABEL_MAX_LENGTH) || key,
      type: type as ExternalLookupFieldType,
    });
  }
  return fields;
}

export function toExternalLookupTimeoutMs(value: unknown): number {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    return EXTERNAL_LOOKUP_TIMEOUT_MS_DEFAULT;
  }
  return Math.min(
    EXTERNAL_LOOKUP_TIMEOUT_MS_MAX,
    Math.max(EXTERNAL_LOOKUP_TIMEOUT_MS_MIN, Math.round(value)),
  );
}

function toTextValue(value: unknown): string | null {
  const text =
    typeof value === "string"
      ? value
      : typeof value === "number" || typeof value === "boolean"
        ? String(value)
        : Array.isArray(value)
          ? value
              .filter(
                (item) => typeof item === "string" || typeof item === "number",
              )
              .join(EXTERNAL_LOOKUP_LIST_VALUE_SEPARATOR)
          : null;
  const trimmed = text?.trim().slice(0, EXTERNAL_LOOKUP_TEXT_VALUE_MAX_LENGTH);
  return trimmed ? trimmed : null;
}

function toNumberValue(value: unknown): number | null {
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  if (typeof value !== "string" || value.trim() === "") return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

export function parseExternalLookupResponse(
  body: unknown,
  declaredFields: PresetExternalLookupField[],
): ExternalLookupFieldValues | null {
  if (!body || typeof body !== "object" || Array.isArray(body)) return null;
  const received = (body as { fields?: unknown }).fields;
  if (!received || typeof received !== "object" || Array.isArray(received)) {
    return null;
  }
  const values: ExternalLookupFieldValues = {};
  for (const field of declaredFields) {
    if (!Object.hasOwn(received, field.key)) continue;
    const raw = (received as Record<string, unknown>)[field.key];
    const value =
      field.type === "number" ? toNumberValue(raw) : toTextValue(raw);
    if (value !== null) values[field.key] = value;
  }
  return values;
}

export function toExternalLookupResult(
  value: unknown,
): ExternalLookupResult | null {
  if (!value || typeof value !== "object") return null;
  const { status, fields } = value as { status?: unknown; fields?: unknown };
  if (!(EXTERNAL_LOOKUP_STATUSES as readonly unknown[]).includes(status)) {
    return null;
  }
  const values: ExternalLookupFieldValues = {};
  if (fields && typeof fields === "object" && !Array.isArray(fields)) {
    for (const [key, entry] of Object.entries(fields)) {
      if (typeof entry === "string" || typeof entry === "number") {
        values[key] = entry;
      }
    }
  }
  return { status: status as ExternalLookupStatus, fields: values };
}

export async function resolveExternalLookup(
  requestLookup: () => Promise<unknown>,
): Promise<ExternalLookupResult> {
  try {
    return (
      toExternalLookupResult(await requestLookup()) ?? failedExternalLookup()
    );
  } catch {
    return failedExternalLookup();
  }
}

export function withExternalLookup<T extends object>(
  card: T,
  externalLookup: ExternalLookupResult,
): T {
  return { ...card, externalLookup };
}

export function externalLookupScanRequest(
  card: PlayingCardWithDistance,
  scan: ExternalLookupScanState,
): ExternalLookupScanRequest {
  return {
    cardId: card.id,
    gameKey: card.gameKey ?? scan.gameKey ?? null,
    lang: card.lang ?? scan.lang ?? null,
    collectionGuid: scan.collectionGuid ?? null,
    isFoil: scan.sessionFoilType != null,
    foilType: scan.sessionFoilType,
    condition: scan.condition ?? null,
    matchPercent: cardMatchPercent(card),
  };
}

export function externalLookupFieldDefinitions(
  externalLookup: PresetExternalLookup | null | undefined,
  labels: ExternalLookupLabels = DEFAULT_EXTERNAL_LOOKUP_LABELS,
): FieldMeta[] {
  if (!externalLookup) return [];
  return [
    {
      field: SCAN_RULE_EXTERNAL_LOOKUP_STATUS_FIELD,
      label: labels.status,
      type: "enum",
      path: `${SCAN_RULE_ROOT}.${EXTERNAL_LOOKUP_STATUS_RULE_PATH}`,
      operators: SCAN_RULE_FOIL_OPERATORS,
      options: [
        { value: "ok", label: labels.statusOk },
        { value: "failed", label: labels.statusFailed },
      ],
    },
    ...externalLookup.fields.map(
      (field): FieldMeta => ({
        field: externalLookupRuleField(field.key),
        label: field.label,
        type: field.type === "number" ? "numeric" : "string",
        path: `${SCAN_RULE_ROOT}.${EXTERNAL_LOOKUP_RULE_PATH}.${field.key}`,
        operators:
          DEFAULT_OPERATORS_BY_FIELD_TYPE[
            field.type === "number" ? "numeric" : "string"
          ],
      }),
    ),
  ];
}
