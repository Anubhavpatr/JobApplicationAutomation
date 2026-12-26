import type { Usage } from "@jobpilot/contracts";
import { query } from "../../database/postgres/connection.ts";

const SINCE = "at > now() - make_interval(days => $1)";
const COUNTS = `count(*) filter (where not reused)::int as requests, count(*) filter (where outcome <> 'ok')::int as failed, coalesce(sum(cost) filter (where not own_key), 0)::float8 / 1000000 as cost`;

/** Counts and costs, never what was asked or answered (ADM-5). The cost is that of the shared keys. */
export async function readUsage(days: number): Promise<Omit<Usage, "days">> {
  const users = await query<Usage["users"][number]>(`select accounts.id::int, name,
      (select count(*)::int from applications where user_id = accounts.id) as applications, (select count(*)::int from applications where user_id = accounts.id and state = 'submitted') as submitted,
      coalesce(requests, 0) as requests, coalesce(failed, 0) as failed, coalesce(reused, 0) as reused, coalesce(switched, 0) as switched, coalesce("ownKey", 0) as "ownKey", coalesce(cost, 0) as cost
    from accounts left join (select user_id, ${COUNTS}, count(*) filter (where reused)::int as reused, count(*) filter (where switched)::int as switched, count(*) filter (where own_key and not reused)::int as "ownKey"
      from ai_use where ${SINCE} group by user_id) used on used.user_id = accounts.id
    where role = 'user' order by cost desc, requests desc, name`, [days]);
  const models = await query<Usage["models"][number]>(`select provider, model, ${COUNTS} from ai_use where ${SINCE} and not reused group by provider, model order by requests desc`, [days]);
  return { users, models };
}
