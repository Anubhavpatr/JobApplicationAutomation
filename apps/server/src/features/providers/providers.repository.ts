import type { ModelEntry, ProviderId, SharedProviderId } from "@jobpilot/contracts";
import { query } from "../../database/postgres/connection.ts";
import { inTransaction } from "../../database/postgres/transaction.ts";
import type { Status } from "./providers.rules.ts";

export async function readOwnKeys(userId: number): Promise<Map<ProviderId, string>> {
  const rows = await query<{ provider: ProviderId; key: string }>("select provider, encrypted_key as key from own_ai_keys where user_id = $1", [userId]);
  return new Map(rows.map(({ provider, key }) => [provider, key]));
}
export async function writeOwnKey(userId: number, provider: ProviderId, encryptedKey: string) {
  await query(`insert into own_ai_keys(user_id, provider, encrypted_key) values ($1, $2, $3)
    on conflict (user_id, provider) do update set encrypted_key = excluded.encrypted_key, updated_at = now()`, [userId, provider, encryptedKey]);
}
/** Returns whether there was one. */
export const deleteOwnKey = async (userId: number, provider: ProviderId) => (await query("delete from own_ai_keys where user_id = $1 and provider = $2 returning provider", [userId, provider])).length > 0;

export async function readSharedKeys(): Promise<Map<SharedProviderId, string>> {
  const rows = await query<{ provider: SharedProviderId; key: string }>("select provider, encrypted_key as key from shared_ai_keys");
  return new Map(rows.map(({ provider, key }) => [provider, key]));
}
export async function writeSharedKey(provider: SharedProviderId, encryptedKey: string) {
  await query("insert into shared_ai_keys(provider, encrypted_key) values ($1, $2) on conflict (provider) do update set encrypted_key = excluded.encrypted_key, updated_at = now()", [provider, encryptedKey]);
}
export const deleteSharedKey = (provider: SharedProviderId) => query("delete from shared_ai_keys where provider = $1", [provider]);

export const readModels = () => query<ModelEntry>(`select provider, model, input_price::float8 as "inputPrice", cached_price::float8 as "cachedPrice", output_price::float8 as "outputPrice" from ai_models order by position`);
export const writeModels = (models: ModelEntry[]) => inTransaction(async () => {
  await query("delete from ai_models");
  await query(`insert into ai_models(provider, model, position, input_price, cached_price, output_price)
    select item ->> 'provider', item ->> 'model', place, (item ->> 'inputPrice')::numeric, (item ->> 'cachedPrice')::numeric, (item ->> 'outputPrice')::numeric
    from jsonb_array_elements($1::jsonb) with ordinality as list(item, place)`, [JSON.stringify(models)]);
});

export interface StoredStatus extends Status { provider: ProviderId; userId: number | null; reason: string | null; offered: string[]; checkedAt: Date }
const STATUS = `provider, user_id::int as "userId", state, problem, reason, failures, rest_until as "restUntil", offered, checked_at as "checkedAt"`;

/** Of the shared keys, and of this user's own if there is a user. */
export const readStatuses = (userId: number | null) => query<StoredStatus>(`select ${STATUS} from provider_status where user_id is null or user_id = $1`, [userId]);

/** `offered` stays as it was if it is left out. */
export async function writeStatus(provider: ProviderId, userId: number | null, { state, problem, failures, restUntil }: Status, reason: string | null, offered?: string[]) {
  await query(`insert into provider_status(provider, user_id, state, problem, failures, rest_until, reason, offered) values ($1, $2, $3, $4, $5, $6, $7, coalesce($8::jsonb, '[]'))
    on conflict (provider, user_id) do update set state = excluded.state, problem = excluded.problem, failures = excluded.failures, rest_until = excluded.rest_until, reason = excluded.reason,
      offered = coalesce($8::jsonb, provider_status.offered), checked_at = now()`, [provider, userId, state, problem, failures, restUntil, reason, offered ? JSON.stringify(offered) : null]);
}
export const deleteStatus = (provider: ProviderId, userId: number | null) => query("delete from provider_status where provider = $1 and user_id is not distinct from $2", [provider, userId]);

/** Every own key and custom address of users who can sign in. */
export const listOwnProviders = () => query<{ provider: ProviderId; userId: number }>(`select distinct provider, user_id::int as "userId" from (
    select provider, user_id from own_ai_keys where provider <> 'custom'
    union all select 'custom', user_id from user_settings where coalesce(value ->> 'customBaseUrl', '') <> ''
  ) own where exists (select 1 from accounts where id = own.user_id and state = 'active')`);
