import { query } from "../../database/postgres/connection.ts";

export interface StoredSearch { value: unknown; suggestedTitles: string[]; suggestedFor: string | null }

export async function readSearch(): Promise<StoredSearch> {
  return (await query<StoredSearch>(`select value, suggested_titles as "suggestedTitles", suggested_for as "suggestedFor" from search_preferences`))[0];
}

export async function writePreferences(value: unknown) {
  await query("update search_preferences set value = $1", [JSON.stringify(value)]);
}

export async function writeSuggestions(titles: string[], fingerprint: string) {
  await query("update search_preferences set suggested_titles = $1, suggested_for = $2", [titles, fingerprint]);
}
