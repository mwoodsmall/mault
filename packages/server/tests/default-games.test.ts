import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { ADAPTERS_BY_GAME_KEY } from "../src/lib/card-search/resolve";
import { DEFAULT_GAMES } from "../src/lib/constants/default-games";
import { defaultGameRow, seedDefaultGames } from "../src/lib/default-games";

describe("default games", () => {
  it("has exactly one game per registered adapter", () => {
    assert.deepEqual(
      DEFAULT_GAMES.map((game) => game.key).sort(),
      Object.keys(ADAPTERS_BY_GAME_KEY).sort(),
    );
  });

  it("builds field definitions with operators and expanded options", () => {
    const mtg = defaultGameRow(DEFAULT_GAMES.find((game) => game.key === "mtg")!);
    const rarity = mtg.fieldDefinitions.find((field) => field.field === "rarity")!;

    assert.equal(rarity.path, "rarity");
    assert.deepEqual(rarity.options?.[0], { label: "Common", value: "common" });
    assert.ok(rarity.operators.length > 0);
    for (const game of DEFAULT_GAMES) {
      for (const field of defaultGameRow(game).fieldDefinitions) {
        assert.ok(field.path && field.field && field.label, `${game.key} ${field.path}`);
        assert.ok(field.operators.length > 0, `${game.key} ${field.field}`);
        if (field.type === "enum") assert.ok(field.options?.length, `${game.key} ${field.field}`);
      }
    }
  });

  it("reports only the games the database actually added", async () => {
    const insertedKeys: unknown[] = [];
    const added = await seedDefaultGames({
      query: async (_text, values) => {
        insertedKeys.push(values[0]);
        return { rowCount: values[0] === "mtg" ? 0 : 1 };
      },
    });

    assert.equal(insertedKeys.length, DEFAULT_GAMES.length);
    assert.ok(!added.includes("mtg"));
    assert.equal(added.length, DEFAULT_GAMES.length - 1);
  });
});
