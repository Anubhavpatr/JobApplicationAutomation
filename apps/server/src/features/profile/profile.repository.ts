import type { Profile } from "@jobpilot/contracts";
import { query } from "../../database/postgres/connection.ts";

export interface StoredProfile extends Profile { versionId: number }

/** The newest version. */
export async function readProfile(userId: number): Promise<StoredProfile | undefined> {
  return (await query<StoredProfile>(`select id::int as "versionId", facts, resume from resume_versions where user_id = $1 order by id desc limit 1`, [userId]))[0];
}

export async function readVersion(userId: number, versionId: number): Promise<StoredProfile | undefined> {
  return (await query<StoredProfile>(`select id::int as "versionId", facts, resume from resume_versions where user_id = $1 and id = $2`, [userId, versionId]))[0];
}

/** Earlier versions stay, because applications were made from them (OWN-3). Those that no application needs are removed. */
export async function addVersion(userId: number, { facts, resume }: Profile) {
  await query(`with added as (insert into resume_versions(user_id, facts, resume) values ($1, $2, $3) returning id)
    delete from resume_versions old using added where old.user_id = $1 and old.id <> added.id and old.created_at < now() - interval '1 day' -- a worker may just be reading it
      and not exists (select 1 from applications a where a.user_id = $1 and a.resume_version_id = old.id)`, [userId, JSON.stringify(facts), JSON.stringify(resume)]);
}
