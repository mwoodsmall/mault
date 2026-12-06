import type { FieldMeta, FieldType } from "@magic-vault/shared";

export type DefaultGameFieldOption = string | [label: string, value: string];

export type DefaultGameField = [
  path: string,
  type: FieldType,
  field: string,
  label: string,
  options?: DefaultGameFieldOption[],
];

export interface DefaultGame {
  key: string;
  name: string;
  foilTypes: string[];
  apiDocsUrl: string | null;
  cardThickness: number | null;
  fields: DefaultGameField[];
}

export interface DefaultGameRow {
  key: string;
  name: string;
  fieldDefinitions: FieldMeta[];
  foilTypes: string[];
  apiDocsUrl: string | null;
  cardThickness: number | null;
}

export interface DefaultGameSeedDatabase {
  query: (
    text: string,
    values: unknown[],
  ) => Promise<{ rowCount: number | null }>;
}
