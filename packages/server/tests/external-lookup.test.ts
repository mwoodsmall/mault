import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import http from "node:http";
import type { AddressInfo } from "node:net";
import { after, before, test } from "node:test";
import {
  WEBHOOK_SIGNATURE_HEADER,
  evaluateRuleGroup,
  externalLookupRuleField,
  failedExternalLookup,
  parseExternalLookupResponse,
  presetExternalLookupFormSchema,
  resolveExternalLookup,
  runScanWorkflow,
  toPresetExternalLookupFields,
  toRuleCard,
  withExternalLookup,
  withScanRuleFields,
  SCAN_RULE_EXTERNAL_LOOKUP_STATUS_FIELD,
  type BinRuleGroup,
  type ExternalLookupResult,
  type PlayingCardWithDistance,
  type PresetExternalLookup,
  type ScanWorkflowAdapter,
} from "@magic-vault/shared";
import {
  buildExternalLookupPayload,
  parseExternalLookupUrl,
  requestExternalLookup,
} from "../src/lib/external-lookup";
import type { ExternalLookupTarget } from "../src/lib/interfaces/external-lookup";
import { pricesForShareLink } from "../src/lib/share-link-pricing";

const LOOKUP: PresetExternalLookup = {
  url: "https://shop.example.com/lookup",
  timeoutMs: 1000,
  fields: [
    { key: "tier", label: "Buylist tier", type: "text" },
    { key: "inStock", label: "In stock", type: "number" },
  ],
};

function rule(
  field: string,
  operator: "equals" | "not_equals" | "gt" | "is_null",
  value: string | number,
): BinRuleGroup {
  return {
    id: "group",
    combinator: "and",
    conditions: [{ id: "condition", field, operator, value }],
  };
}

function ruleCardWith(externalLookup: ExternalLookupResult | null) {
  const card = { id: "card", name: "Card" } as PlayingCardWithDistance;
  return toRuleCard(
    externalLookup ? withExternalLookup(card, externalLookup) : card,
    {},
  );
}

test("the response keeps only declared fields and coerces their types", () => {
  assert.deepEqual(
    parseExternalLookupResponse(
      {
        fields: {
          tier: " A ",
          inStock: "3",
          undeclared: "ignored",
        },
      },
      LOOKUP.fields,
    ),
    { tier: "A", inStock: 3 },
  );
  assert.deepEqual(
    parseExternalLookupResponse(
      { fields: { tier: ["staple", "reserved"], inStock: "many" } },
      LOOKUP.fields,
    ),
    { tier: "staple, reserved" },
  );
  assert.deepEqual(
    parseExternalLookupResponse({ fields: { tier: null } }, LOOKUP.fields),
    {},
  );
});

test("a response without a fields object is rejected", () => {
  assert.equal(parseExternalLookupResponse({ tier: "A" }, LOOKUP.fields), null);
  assert.equal(parseExternalLookupResponse([], LOOKUP.fields), null);
  assert.equal(parseExternalLookupResponse("ok", LOOKUP.fields), null);
  assert.equal(
    parseExternalLookupResponse({ fields: ["A"] }, LOOKUP.fields),
    null,
  );
});

test("stored field declarations drop invalid and duplicate keys", () => {
  assert.deepEqual(
    toPresetExternalLookupFields([
      { key: "tier", label: " Tier ", type: "text" },
      { key: "tier", label: "Again", type: "text" },
      { key: "1bad", label: "Bad", type: "text" },
      { key: "count", label: "", type: "number" },
      { key: "list", label: "List", type: "set" },
      null,
    ]),
    [
      { key: "tier", label: "Tier", type: "text" },
      { key: "count", label: "count", type: "number" },
    ],
  );
});

test("the form schema rejects duplicate keys and out-of-range timeouts", () => {
  const valid = {
    url: "https://shop.example.com/lookup",
    timeoutMs: 1000,
    fields: LOOKUP.fields,
  };
  assert.equal(presetExternalLookupFormSchema.safeParse(valid).success, true);
  assert.equal(
    presetExternalLookupFormSchema.safeParse({
      ...valid,
      fields: [LOOKUP.fields[0], LOOKUP.fields[0]],
    }).success,
    false,
  );
  assert.equal(
    presetExternalLookupFormSchema.safeParse({ ...valid, timeoutMs: 60_000 })
      .success,
    false,
  );
  assert.equal(
    presetExternalLookupFormSchema.safeParse({ ...valid, fields: [] }).success,
    false,
  );
});

test("rules read looked-up fields and the lookup status from the scan", () => {
  const fields = withScanRuleFields([], [], "mtg", undefined, [], LOOKUP);
  const received = ruleCardWith({
    status: "ok",
    fields: { tier: "A", inStock: 3 },
  });
  assert.equal(
    evaluateRuleGroup(
      received,
      rule(externalLookupRuleField("tier"), "equals", "a"),
      fields,
    ),
    true,
  );
  assert.equal(
    evaluateRuleGroup(
      received,
      rule(externalLookupRuleField("inStock"), "gt", 2),
      fields,
    ),
    true,
  );
  assert.equal(
    evaluateRuleGroup(
      received,
      rule(SCAN_RULE_EXTERNAL_LOOKUP_STATUS_FIELD, "equals", "ok"),
      fields,
    ),
    true,
  );
});

test("a failed lookup leaves fields empty and is visible to rules", () => {
  const fields = withScanRuleFields([], [], "mtg", undefined, [], LOOKUP);
  const failed = ruleCardWith(failedExternalLookup());
  assert.equal(
    evaluateRuleGroup(
      failed,
      rule(externalLookupRuleField("tier"), "is_null", ""),
      fields,
    ),
    true,
  );
  assert.equal(
    evaluateRuleGroup(
      failed,
      rule(externalLookupRuleField("inStock"), "gt", 0),
      fields,
    ),
    false,
  );
  assert.equal(
    evaluateRuleGroup(
      failed,
      rule(SCAN_RULE_EXTERNAL_LOOKUP_STATUS_FIELD, "equals", "failed"),
      fields,
    ),
    true,
  );
});

test("presets without a lookup expose no external rule fields", () => {
  const fields = withScanRuleFields([], [], "mtg");
  assert.equal(
    fields.some(
      (field) =>
        field.field === SCAN_RULE_EXTERNAL_LOOKUP_STATUS_FIELD ||
        field.field.startsWith(externalLookupRuleField("")),
    ),
    false,
  );
});

interface WorkflowOutcome {
  card: PlayingCardWithDistance | null;
}

function lookupWorkflow(
  overrides: Partial<ScanWorkflowAdapter<null, WorkflowOutcome>>,
) {
  const saved: WorkflowOutcome[] = [];
  const adapter: ScanWorkflowAdapter<null, WorkflowOutcome> = {
    controlStage: "before-identify",
    capture: async () => null,
    readControl: () => null,
    applyControl: () => {},
    identify: async () => ({
      card: { id: "card", name: "Card" } as PlayingCardWithDistance,
    }),
    card: (outcome) => outcome.card,
    isRemoval: () => false,
    remove: () => {},
    isDuplicate: () => false,
    duplicate: (outcome) => {
      saved.push(outcome);
    },
    matched: (outcome) => {
      saved.push(outcome);
    },
    unmatched: () => {},
    withExternalLookup: (outcome, externalLookup) =>
      outcome.card
        ? { card: withExternalLookup(outcome.card, externalLookup) }
        : outcome,
    ...overrides,
  };
  return { saved, run: () => runScanWorkflow(adapter) };
}

test("the workflow attaches looked-up fields before the card is routed", async () => {
  const scan = lookupWorkflow({
    lookUpExternalFields: async () => ({
      status: "ok",
      fields: { tier: "A" },
    }),
  });
  assert.equal(await scan.run(), "matched");
  assert.deepEqual(scan.saved[0].card?.externalLookup, {
    status: "ok",
    fields: { tier: "A" },
  });
});

test("a lookup that throws still routes the card, marked as failed", async () => {
  const scan = lookupWorkflow({
    lookUpExternalFields: () => Promise.reject(new Error("offline")),
  });
  assert.equal(await scan.run(), "matched");
  assert.deepEqual(scan.saved[0].card?.externalLookup, failedExternalLookup());
});

test("a held duplicate keeps its looked-up fields", async () => {
  const scan = lookupWorkflow({
    isDuplicate: () => true,
    lookUpExternalFields: async () => ({ status: "ok", fields: { tier: "B" } }),
  });
  assert.equal(await scan.run(), "duplicate");
  assert.equal(scan.saved[0].card?.externalLookup?.fields.tier, "B");
});

test("presets without a lookup leave the card untouched", async () => {
  const scan = lookupWorkflow({ lookUpExternalFields: () => null });
  assert.equal(await scan.run(), "matched");
  assert.equal(scan.saved[0].card?.externalLookup, undefined);
});

test("resolveExternalLookup turns malformed replies into a failed lookup", async () => {
  assert.deepEqual(
    await resolveExternalLookup(async () => ({ status: "weird" })),
    failedExternalLookup(),
  );
  assert.deepEqual(
    await resolveExternalLookup(async () => undefined),
    failedExternalLookup(),
  );
  assert.deepEqual(
    await resolveExternalLookup(async () => ({
      status: "ok",
      fields: { tier: "A", nested: { no: true } },
    })),
    { status: "ok", fields: { tier: "A" } },
  );
});

const SECRET = "lksec_test";
const received: { signature: string; body: string }[] = [];
let server: http.Server;
let baseUrl = "";
const previousEnv = {
  authProvider: process.env.AUTH_PROVIDER,
  allowPrivate: process.env.EXTERNAL_LOOKUP_ALLOW_PRIVATE_URLS,
};

function allowPrivateUrls(isAllowed: boolean) {
  process.env.AUTH_PROVIDER = "local";
  process.env.EXTERNAL_LOOKUP_ALLOW_PRIVATE_URLS = isAllowed ? "true" : "false";
}

before(async () => {
  server = http.createServer((request, response) => {
    const chunks: Buffer[] = [];
    request.on("data", (chunk: Buffer) => chunks.push(chunk));
    request.on("end", () => {
      received.push({
        signature: String(
          request.headers[WEBHOOK_SIGNATURE_HEADER.toLowerCase()],
        ),
        body: Buffer.concat(chunks).toString("utf8"),
      });
      if (request.url === "/slow") return;
      if (request.url === "/error") {
        response.writeHead(500).end("nope");
        return;
      }
      if (request.url === "/not-json") {
        response.writeHead(200).end("<html>");
        return;
      }
      if (request.url === "/no-fields") {
        response.writeHead(200).end(JSON.stringify({ tier: "A" }));
        return;
      }
      response
        .writeHead(200, { "Content-Type": "application/json" })
        .end(JSON.stringify({ fields: { tier: "A", inStock: 4, other: 1 } }));
    });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

after(async () => {
  process.env.AUTH_PROVIDER = previousEnv.authProvider;
  process.env.EXTERNAL_LOOKUP_ALLOW_PRIVATE_URLS = previousEnv.allowPrivate;
  server.closeAllConnections();
  await new Promise((resolve) => server.close(resolve));
});

function target(path: string, timeoutMs = 1000): ExternalLookupTarget {
  return {
    presetGuid: "preset-guid",
    presetName: "Buylist sort",
    url: `${baseUrl}${path}`,
    secret: SECRET,
    timeoutMs,
    fields: LOOKUP.fields,
  };
}

function payloadFor(lookupTarget: ExternalLookupTarget) {
  return buildExternalLookupPayload({
    target: lookupTarget,
    card: {
      id: "card-1",
      name: "Card",
      set: "SET",
      setName: "Set",
      collectorNumber: "12",
      rarity: "rare",
      lang: "en",
      tcgplayerId: "12345",
      price: 1.5,
      priceFoil: null,
    },
    gameKey: "mtg",
    collection: { guid: "collection-guid", name: "Intake" },
    isFoil: false,
    foilType: "Etched",
    condition: "NM",
    matchPercent: 96.4,
    isTest: false,
  });
}

test("a lookup posts a signed card and returns the declared fields", async () => {
  allowPrivateUrls(true);
  received.length = 0;
  const lookupTarget = target("/ok");
  const result = await requestExternalLookup(
    lookupTarget,
    payloadFor(lookupTarget),
  );
  assert.deepEqual(result, {
    status: "ok",
    fields: { tier: "A", inStock: 4 },
    httpStatus: 200,
    error: null,
  });
  const [{ signature, body }] = received;
  const [timestampPart, signaturePart] = signature.split(",");
  const timestamp = timestampPart.replace("t=", "");
  assert.equal(
    signaturePart,
    `v1=${createHmac("sha256", SECRET).update(`${timestamp}.${body}`).digest("hex")}`,
  );
  const sent = JSON.parse(body);
  assert.equal(sent.object, "scan_lookup");
  assert.equal(sent.card.id, "card-1");
  assert.equal(sent.card.tcgplayer_product_id, 12345);
  assert.deepEqual(sent.card.prices, {
    usd: "1.50",
    usd_foil: null,
    eur: null,
    eur_foil: null,
  });
  assert.deepEqual(sent.scan, {
    finish: "nonfoil",
    foil_type: null,
    condition: "NM",
    match_percent: 96.4,
  });
  assert.equal(sent.preset.id, "preset-guid");
  assert.equal(sent.collection.name, "Intake");
});

test("slow, failing and malformed APIs all end as a failed lookup", async () => {
  allowPrivateUrls(true);
  for (const [path, timeoutMs] of [
    ["/slow", 200],
    ["/error", 1000],
    ["/not-json", 1000],
    ["/no-fields", 1000],
  ] as const) {
    const lookupTarget = target(path, timeoutMs);
    const result = await requestExternalLookup(
      lookupTarget,
      payloadFor(lookupTarget),
    );
    assert.equal(result.status, "failed", path);
    assert.deepEqual(result.fields, {}, path);
    assert.ok(result.error, path);
  }
});

test("private and plain http targets are refused unless a local install opts in", async () => {
  allowPrivateUrls(false);
  received.length = 0;
  assert.equal(parseExternalLookupUrl(`${baseUrl}/ok`), null);
  assert.equal(parseExternalLookupUrl("https://10.0.0.5/lookup"), null);
  assert.equal(parseExternalLookupUrl("https://localhost/lookup"), null);
  assert.ok(parseExternalLookupUrl("https://shop.example.com/lookup"));
  const lookupTarget = target("/ok");
  const result = await requestExternalLookup(
    lookupTarget,
    payloadFor(lookupTarget),
  );
  assert.equal(result.status, "failed");
  assert.equal(received.length, 0);

  process.env.AUTH_PROVIDER = "neon";
  process.env.EXTERNAL_LOOKUP_ALLOW_PRIVATE_URLS = "true";
  assert.equal(parseExternalLookupUrl(`${baseUrl}/ok`), null);

  allowPrivateUrls(true);
  assert.ok(parseExternalLookupUrl(`${baseUrl}/ok`));
});

test("share link reads never include looked-up values, with or without prices", () => {
  const page = {
    cards: [
      {
        scanId: "scan",
        card: {
          id: "card",
          price: 2,
          externalLookup: { status: "ok", fields: { tier: "A" } },
        },
      },
    ],
  };
  assert.deepEqual(pricesForShareLink(page, true), {
    cards: [{ scanId: "scan", card: { id: "card", price: 2 } }],
  });
  assert.deepEqual(pricesForShareLink(page, false), {
    cards: [{ scanId: "scan", card: { id: "card" } }],
  });
});
