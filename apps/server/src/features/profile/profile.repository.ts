import type { Profile } from "@jobpilot/contracts";
import { query } from "../../database/postgres/connection.ts";

export async function readProfile(): Promise<Profile | undefined> {
  return (await query<Profile>("select facts, resume from profile"))[0];
}

export async function writeProfile({ facts, resume }: Profile) {
  await query(`insert into profile(facts, resume) values ($1, $2)
    on conflict (id) do update set facts = excluded.facts, resume = excluded.resume, updated_at = now()`, [JSON.stringify(facts), JSON.stringify(resume)]);
}
