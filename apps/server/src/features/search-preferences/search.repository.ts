import { query } from "../../database/postgres/connection.ts";

export interface StoredSearch { value: unknown; suggestedTitles: string[]; suggestedFor: string | null }

export async function readSearch(userId: number): Promise<StoredSearch> {
  return (await query<StoredSearch>(`select value, suggested_titles as "suggestedTitles", suggested_for as "suggestedFor" from user_search where user_id = $1`, [userId]))[0]
    ?? { value: {}, suggestedTitles: [], suggestedFor: null };
}

export async function writePreferences(userId: number, value: unknown) {
  await query("insert into user_search(user_id, value) values ($1, $2) on conflict (user_id) do update set value = excluded.value", [userId, JSON.stringify(value)]);
}

export async function writeSuggestions(userId: number, titles: string[], fingerprint: string) {
  await query(`insert into user_search(user_id, suggested_titles, suggested_for) values ($1, $2, $3)
    on conflict (user_id) do update set suggested_titles = excluded.suggested_titles, suggested_for = excluded.suggested_for`, [userId, titles, fingerprint]);
}
