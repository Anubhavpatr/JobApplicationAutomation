import { query } from "../../src/database/postgres/connection.ts";
import { claimStep, finishStep, getStep } from "../../src/features/steps/steps.service.ts";
import { HANDLERS } from "../../src/workers/step-handlers.ts";

/** Does one step here and now, for tests that are not about the queue. Gives its result. */
export async function runStep(userId: number, id: number): Promise<any> {
  await query("update steps set sent_at = now() where id = $1", [id]);
  const step = await claimStep(id);
  if (!step) throw new Error(`Step ${id} cannot be taken`);
  const done = await HANDLERS[step.kind](step);
  await finishStep(step, done?.result, done?.save);
  return (await getStep(userId, id)).result;
}

/** Does every step that waits, such as those that a change starts by itself. */
export async function runWaitingSteps(userId: number) {
  for (const { id } of await query<{ id: number }>("select id::int from steps where user_id = $1 and status = 'pending' order by id", [userId])) await runStep(userId, id);
}
