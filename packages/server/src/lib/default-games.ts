import { buildFieldDefinition } from "@magic-vault/shared";
import { DEFAULT_GAMES } from "./constants/default-games";
import type {
  DefaultGame,
  DefaultGameRow,
  DefaultGameSeedDatabase,
} from "./interfaces/default-games";

export function defaultGameRow(game: DefaultGame): DefaultGameRow {
  return {
    key: game.key,
    name: game.name,
    foilTypes: game.foilTypes,
    apiDocsUrl: game.apiDocsUrl,
    cardThickness: game.cardThickness,
    fieldDefinitions: game.fields.map(([path, type, field, label, options]) =>
      buildFieldDefinition({
        path,
        type,
        field,
        label,
        options: options?.map((option) =>
          typeof option === "string"
            ? { label: option, value: option }
            : { label: option[0], value: option[1] },
        ),
      }),
    ),
  };
}

export async function seedDefaultGames(
  database: DefaultGameSeedDatabase,
): Promise<string[]> {
  const addedGameKeys: string[] = [];
  for (const game of DEFAULT_GAMES) {
    const row = defaultGameRow(game);
    const result = await database.query(
      `INSERT INTO games (key, name, field_definitions, foil_types, api_docs_url, card_thickness)
       SELECT $1, $2, $3::jsonb, $4::jsonb, $5, $6
       WHERE NOT EXISTS (SELECT 1 FROM games WHERE key = $1)`,
      [
        row.key,
        row.name,
        JSON.stringify(row.fieldDefinitions),
        JSON.stringify(row.foilTypes),
        row.apiDocsUrl,
        row.cardThickness,
      ],
    );
    if (result.rowCount) addedGameKeys.push(row.key);
  }
  return addedGameKeys;
}
