import {
  EXTERNAL_LOOKUP_REQUEST_OBJECT,
  EXTERNAL_LOOKUP_SECRET_PREFIX,
  EXTERNAL_LOOKUP_URL_MAX_LENGTH,
  WEBHOOK_SIGNATURE_HEADER,
  parseExternalLookupResponse,
  toExternalLookupTimeoutMs,
  toPresetExternalLookupFields,
  type ExternalLookupResponse,
  type PresetExternalLookup,
} from "@magic-vault/shared";
import { randomBytes, randomUUID } from "node:crypto";
import http from "node:http";
import https from "node:https";
import {
  EXTERNAL_LOOKUP_ERROR_MAX_LENGTH,
  EXTERNAL_LOOKUP_RESPONSE_MAX_BYTES,
  EXTERNAL_LOOKUP_SECRET_RANDOM_BYTES,
  EXTERNAL_LOOKUP_USER_AGENT,
} from "./constants/external-lookup";
import type {
  ExternalLookupHttpResult,
  ExternalLookupPayloadInput,
  ExternalLookupTarget,
} from "./interfaces/external-lookup";
import { signWebhookBody } from "./webhooks/delivery";
import { createSafeLookup, parseOutboundUrl } from "./webhooks/url-safety";

export function isPrivateExternalLookupUrlAllowed(): boolean {
  return (
    process.env.AUTH_PROVIDER === "local" &&
    process.env.EXTERNAL_LOOKUP_ALLOW_PRIVATE_URLS === "true"
  );
}

const lookupAllowedAddress = createSafeLookup(
  isPrivateExternalLookupUrlAllowed,
);

export function parseExternalLookupUrl(value: string): URL | null {
  return parseOutboundUrl(
    value,
    EXTERNAL_LOOKUP_URL_MAX_LENGTH,
    isPrivateExternalLookupUrlAllowed(),
  );
}

export function generateExternalLookupSecret(): string {
  return `${EXTERNAL_LOOKUP_SECRET_PREFIX}${randomBytes(EXTERNAL_LOOKUP_SECRET_RANDOM_BYTES).toString("base64url")}`;
}

export function toPresetExternalLookup(row: {
  externalLookupUrl: string | null;
  externalLookupTimeoutMs: number;
  externalLookupFields: unknown;
}): PresetExternalLookup | null {
  if (!row.externalLookupUrl) return null;
  return {
    url: row.externalLookupUrl,
    timeoutMs: toExternalLookupTimeoutMs(row.externalLookupTimeoutMs),
    fields: toPresetExternalLookupFields(row.externalLookupFields),
  };
}

function formatPrice(value: number | null | undefined): string | null {
  return typeof value === "number" && Number.isFinite(value)
    ? value.toFixed(2)
    : null;
}

function toProductId(value: string | null | undefined): number | null {
  if (!value || !/^\d+$/.test(value)) return null;
  const id = Number(value);
  return Number.isSafeInteger(id) && id > 0 ? id : null;
}

export function buildExternalLookupPayload(input: ExternalLookupPayloadInput) {
  const { card, target } = input;
  return {
    object: EXTERNAL_LOOKUP_REQUEST_OBJECT,
    id: randomUUID(),
    created_at: new Date().toISOString(),
    is_test: input.isTest,
    preset: { object: "preset", id: target.presetGuid, name: target.presetName },
    collection: input.collection
      ? {
          object: "collection",
          id: input.collection.guid,
          name: input.collection.name,
        }
      : null,
    scan: {
      finish: input.isFoil ? "foil" : "nonfoil",
      foil_type: input.isFoil ? input.foilType : null,
      condition: input.condition,
      match_percent: input.matchPercent,
    },
    card: {
      object: "card",
      id: card.id,
      name: card.name,
      set: card.set,
      set_name: card.setName,
      collector_number: card.collectorNumber,
      rarity: card.rarity,
      lang: card.lang,
      game: input.gameKey,
      tcgplayer_product_id: toProductId(card.tcgplayerId),
      prices: {
        usd: formatPrice(card.price),
        usd_foil: formatPrice(card.priceFoil),
        eur: formatPrice(card.priceEur),
        eur_foil: formatPrice(card.priceEurFoil),
      },
    },
  };
}

function postExternalLookup(
  url: URL,
  secret: string,
  body: string,
  timeoutMs: number,
): Promise<ExternalLookupHttpResult> {
  const client = url.protocol === "http:" ? http : https;
  const timestamp = Math.floor(Date.now() / 1000);
  return new Promise((resolve) => {
    let isSettled = false;
    const settle = (result: ExternalLookupHttpResult) => {
      if (isSettled) return;
      isSettled = true;
      clearTimeout(deadline);
      resolve(result);
    };
    const request = client.request(
      url,
      {
        method: "POST",
        lookup: lookupAllowedAddress,
        headers: {
          "Content-Type": "application/json",
          "Content-Length": Buffer.byteLength(body),
          Accept: "application/json",
          "User-Agent": EXTERNAL_LOOKUP_USER_AGENT,
          [WEBHOOK_SIGNATURE_HEADER]: signWebhookBody(secret, timestamp, body),
        },
      },
      (response) => {
        const status = response.statusCode ?? null;
        const chunks: Buffer[] = [];
        let receivedBytes = 0;
        response.on("data", (chunk: Buffer) => {
          receivedBytes += chunk.length;
          if (receivedBytes > EXTERNAL_LOOKUP_RESPONSE_MAX_BYTES) {
            request.destroy();
            settle({
              status,
              body: null,
              error: "The response was too large.",
            });
            return;
          }
          chunks.push(chunk);
        });
        response.on("end", () => {
          settle({
            status,
            body: Buffer.concat(chunks).toString("utf8"),
            error: null,
          });
        });
        response.on("error", (err) => {
          settle({ status, body: null, error: err.message });
        });
      },
    );
    const deadline = setTimeout(() => {
      request.destroy();
      settle({
        status: null,
        body: null,
        error: `No response within ${timeoutMs} ms.`,
      });
    }, timeoutMs);
    request.on("error", (err) => {
      settle({ status: null, body: null, error: err.message });
    });
    request.end(body);
  });
}

function failedResponse(
  httpStatus: number | null,
  error: string,
): ExternalLookupResponse {
  return {
    status: "failed",
    fields: {},
    httpStatus,
    error: error.slice(0, EXTERNAL_LOOKUP_ERROR_MAX_LENGTH),
  };
}

export async function requestExternalLookup(
  target: ExternalLookupTarget,
  payload: unknown,
): Promise<ExternalLookupResponse> {
  const url = parseExternalLookupUrl(target.url);
  if (!url) return failedResponse(null, "The URL isn't allowed.");
  const result = await postExternalLookup(
    url,
    target.secret,
    JSON.stringify(payload),
    target.timeoutMs,
  );
  if (result.error !== null || result.body === null) {
    return failedResponse(result.status, result.error ?? "No response body.");
  }
  if (result.status === null || result.status < 200 || result.status >= 300) {
    return failedResponse(
      result.status,
      `Responded with HTTP ${result.status}.`,
    );
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(result.body);
  } catch {
    return failedResponse(result.status, "The response wasn't valid JSON.");
  }
  const fields = parseExternalLookupResponse(parsed, target.fields);
  if (!fields) {
    return failedResponse(
      result.status,
      'The response needs a "fields" object.',
    );
  }
  return { status: "ok", fields, httpStatus: result.status, error: null };
}
