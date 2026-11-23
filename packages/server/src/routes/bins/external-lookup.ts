import {
  presetExternalLookupFormSchema,
  toCardCondition,
  toPresetExternalLookupFields,
  toExternalLookupTimeoutMs,
  type ExternalLookupResponse,
  type ExternalLookupScanRequest,
} from "@magic-vault/shared";
import { and, eq } from "drizzle-orm";
import { Hono } from "hono";
import { authQuery, type Transaction } from "../../db";
import { binSets, collections, games } from "../../db/schema";
import { catalogCardKey, loadCatalogCards } from "../../lib/card-catalog";
import {
  EXTERNAL_LOOKUP_MANAGER_MESSAGE,
  EXTERNAL_LOOKUP_MANAGER_ROLES,
  EXTERNAL_LOOKUP_NOT_CONFIGURED_MESSAGE,
  EXTERNAL_LOOKUP_SAMPLE_CARD,
  EXTERNAL_LOOKUP_URL_MESSAGE,
} from "../../lib/constants/external-lookup";
import { UUID_PATTERN } from "../../lib/constants/validation";
import {
  buildExternalLookupPayload,
  generateExternalLookupSecret,
  parseExternalLookupUrl,
  requestExternalLookup,
} from "../../lib/external-lookup";
import type {
  ExternalLookupCard,
  ExternalLookupTarget,
} from "../../lib/interfaces/external-lookup";
import {
  markRequestAsReadOnly,
  requireAuth,
  requireOrg,
  type AppEnv,
} from "../../middleware/auth";
import { loadSets } from "./shared";

async function findPreset(tx: Transaction, orgId: string, guid: string) {
  if (!UUID_PATTERN.test(guid)) return undefined;
  const [preset] = await tx
    .select({
      id: binSets.id,
      guid: binSets.guid,
      name: binSets.name,
      gameKey: games.key,
      externalLookupUrl: binSets.externalLookupUrl,
      externalLookupSecret: binSets.externalLookupSecret,
      externalLookupTimeoutMs: binSets.externalLookupTimeoutMs,
      externalLookupFields: binSets.externalLookupFields,
    })
    .from(binSets)
    .leftJoin(games, eq(games.id, binSets.gameId))
    .where(
      and(
        eq(binSets.guid, guid),
        eq(binSets.orgId, orgId),
        eq(binSets.isDeleted, false),
      ),
    )
    .limit(1);
  return preset;
}

async function findCollection(
  tx: Transaction,
  orgId: string,
  guid: string | null | undefined,
) {
  if (!guid || !UUID_PATTERN.test(guid)) return null;
  const [collection] = await tx
    .select({ guid: collections.guid, name: collections.name })
    .from(collections)
    .where(
      and(
        eq(collections.guid, guid),
        eq(collections.orgId, orgId),
        eq(collections.isDeleted, false),
      ),
    )
    .limit(1);
  return collection?.guid
    ? { guid: collection.guid, name: collection.name }
    : null;
}

async function findLookupCard(
  request: ExternalLookupScanRequest,
  gameKey: string | null,
): Promise<ExternalLookupCard | null> {
  if (!request.cardId) return EXTERNAL_LOOKUP_SAMPLE_CARD;
  if (!gameKey || !request.lang) return null;
  const key = { gameKey, lang: request.lang, cardId: request.cardId };
  const card = (await loadCatalogCards([key])).get(catalogCardKey(key));
  return card ? { ...card, lang: card.lang ?? request.lang } : null;
}

export const externalLookupRoute = new Hono<AppEnv>()
  .put("/:guid/external-lookup", requireAuth, requireOrg, async (c) => {
    const orgId = c.get("orgId");
    if (!EXTERNAL_LOOKUP_MANAGER_ROLES.includes(c.get("orgRole"))) {
      return c.json({ success: false, message: EXTERNAL_LOOKUP_MANAGER_MESSAGE });
    }
    const input = presetExternalLookupFormSchema.safeParse(await c.req.json());
    if (!input.success || !parseExternalLookupUrl(input.data.url)) {
      return c.json(
        { success: false, message: EXTERNAL_LOOKUP_URL_MESSAGE, urlInvalid: true },
        400,
      );
    }
    const result = await authQuery(c.get("jwtClaims"), async (tx) => {
      const preset = await findPreset(tx, orgId, c.req.param("guid"));
      if (!preset) return { success: false, message: "Set not found." };
      const secret = preset.externalLookupSecret
        ? null
        : generateExternalLookupSecret();
      await tx
        .update(binSets)
        .set({
          externalLookupUrl: input.data.url,
          externalLookupTimeoutMs: input.data.timeoutMs,
          externalLookupFields: input.data.fields,
          ...(secret ? { externalLookupSecret: secret } : {}),
          updatedAt: new Date(),
        })
        .where(eq(binSets.id, preset.id));
      return { ...(await loadSets(tx, orgId)), secret };
    });
    return c.json(result);
  })
  .delete("/:guid/external-lookup", requireAuth, requireOrg, async (c) => {
    const orgId = c.get("orgId");
    if (!EXTERNAL_LOOKUP_MANAGER_ROLES.includes(c.get("orgRole"))) {
      return c.json({ success: false, message: EXTERNAL_LOOKUP_MANAGER_MESSAGE });
    }
    const result = await authQuery(c.get("jwtClaims"), async (tx) => {
      const preset = await findPreset(tx, orgId, c.req.param("guid"));
      if (!preset) return { success: false, message: "Set not found." };
      await tx
        .update(binSets)
        .set({
          externalLookupUrl: null,
          externalLookupSecret: null,
          externalLookupFields: [],
          updatedAt: new Date(),
        })
        .where(eq(binSets.id, preset.id));
      return loadSets(tx, orgId);
    });
    return c.json(result);
  })
  .post("/:guid/external-lookup/secret", requireAuth, requireOrg, async (c) => {
    const orgId = c.get("orgId");
    if (!EXTERNAL_LOOKUP_MANAGER_ROLES.includes(c.get("orgRole"))) {
      return c.json({ success: false, message: EXTERNAL_LOOKUP_MANAGER_MESSAGE });
    }
    const result = await authQuery(c.get("jwtClaims"), async (tx) => {
      const preset = await findPreset(tx, orgId, c.req.param("guid"));
      if (!preset?.externalLookupUrl) {
        return {
          success: false,
          message: EXTERNAL_LOOKUP_NOT_CONFIGURED_MESSAGE,
        };
      }
      const secret = generateExternalLookupSecret();
      await tx
        .update(binSets)
        .set({ externalLookupSecret: secret, updatedAt: new Date() })
        .where(eq(binSets.id, preset.id));
      return { success: true, data: { secret } };
    });
    return c.json(result);
  })
  .post(
    "/:guid/external-lookup/requests",
    requireAuth,
    requireOrg,
    markRequestAsReadOnly,
    async (c) => {
      const orgId = c.get("orgId");
      const request = await c.req.json<ExternalLookupScanRequest>();
      const { preset, collection } = await authQuery(
        c.get("jwtClaims"),
        async (tx) => ({
          preset: await findPreset(tx, orgId, c.req.param("guid")),
          collection: await findCollection(tx, orgId, request.collectionGuid),
        }),
      );
      if (
        !preset?.guid ||
        !preset.externalLookupUrl ||
        !preset.externalLookupSecret
      ) {
        return c.json({
          success: false,
          message: EXTERNAL_LOOKUP_NOT_CONFIGURED_MESSAGE,
        });
      }
      const gameKey =
        typeof request.gameKey === "string" && request.gameKey
          ? request.gameKey
          : preset.gameKey;
      const card = await findLookupCard(request, gameKey);
      if (!card) {
        const data: ExternalLookupResponse = {
          status: "failed",
          fields: {},
          httpStatus: null,
          error: "The card isn't in the catalog.",
        };
        return c.json({ success: true, data });
      }
      const target: ExternalLookupTarget = {
        presetGuid: preset.guid,
        presetName: preset.name,
        url: preset.externalLookupUrl,
        secret: preset.externalLookupSecret,
        timeoutMs: toExternalLookupTimeoutMs(preset.externalLookupTimeoutMs),
        fields: toPresetExternalLookupFields(preset.externalLookupFields),
      };
      const isFoil = request.isFoil === true;
      const data = await requestExternalLookup(
        target,
        buildExternalLookupPayload({
          target,
          card,
          gameKey,
          collection,
          isFoil,
          foilType:
            isFoil && typeof request.foilType === "string"
              ? request.foilType
              : null,
          condition: request.condition
            ? toCardCondition(request.condition)
            : null,
          matchPercent:
            typeof request.matchPercent === "number" &&
            Number.isFinite(request.matchPercent)
              ? request.matchPercent
              : null,
          isTest: !request.cardId,
        }),
      );
      return c.json({ success: true, data });
    },
  );
