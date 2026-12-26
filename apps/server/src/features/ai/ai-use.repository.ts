import { query } from "../../database/postgres/connection.ts";
import type { AiProblem, TokenUse } from "../../integrations/ai/ai-provider.ts";
import type { Candidate } from "../providers/providers.rules.ts";

/** What requests are for, as a label for counts. */
export type Purpose = "documents" | "answers" | "same question" | "resume" | "titles" | "help";

export interface AiUse extends Candidate, TokenUse {
  userId: number; applicationId: number | undefined; purpose: Purpose;
  outcome: "ok" | AiProblem; switched: boolean; reused: boolean; suspicious: string[];
  /** In millionths of a US dollar. */
  cost: number;
}

/** One record per request (PROV-6), never with what was asked or answered. */
export async function addUse(use: AiUse) {
  await query(`insert into ai_use(user_id, application_id, purpose, provider, model, own_key, outcome, switched, reused, suspicious, input_tokens, cached_tokens, output_tokens, cost)
    values ($1, (select id from applications where id = $2), $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14)`,
    [use.userId, use.applicationId ?? null, use.purpose, use.provider, use.model, use.ownKey, use.outcome, use.switched, use.reused, use.suspicious, use.input + use.written, use.cached, use.output, use.cost]);
}
