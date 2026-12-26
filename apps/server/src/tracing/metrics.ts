import { collectDefaultMetrics, Counter, Gauge, Histogram, Registry } from "@prometheus-io/client";

/** Everything that is measured. Labels are only names from short, fixed lists: an ID as a label would take up more storage with each new value. */
export const registry = new Registry();
collectDefaultMetrics({ register: registry });
const registers = [registry];

export type Outcome = "ok" | "refused" | "failed" | "timeout";

export const requestSeconds = new Histogram({
  name: "jobpilot_request_seconds", help: "Requests to the backend", labelNames: ["method", "route", "status"] as const, registers,
  buckets: [0.01, 0.05, 0.1, 0.25, 0.5, 1, 2.5, 5, 10, 30, 120],
});
export const callSeconds = new Histogram({
  name: "jobpilot_call_seconds", help: "Calls to other services", labelNames: ["service", "operation", "outcome"] as const, registers,
  buckets: [0.005, 0.02, 0.1, 0.5, 1, 2.5, 5, 10, 30, 60, 180],
});
export const stepSeconds = new Histogram({
  name: "jobpilot_step_seconds", help: "Steps of background work", labelNames: ["step", "outcome"] as const, registers,
  buckets: [0.1, 0.5, 1, 2.5, 5, 10, 30, 60, 120, 300],
});
export const aiAnswers = new Counter({ name: "jobpilot_ai_answers_total", help: "AI answers, from the provider or used again", labelNames: ["source"] as const, registers });
export const aiRequests = new Counter({ name: "jobpilot_ai_requests_total", help: "Requests to AI providers", labelNames: ["provider", "purpose", "outcome"] as const, registers });
export const aiCost = new Counter({ name: "jobpilot_ai_cost_dollars_total", help: "What AI requests cost, in US dollars", labelNames: ["provider", "key"] as const, registers });
export const aiSwitches = new Counter({ name: "jobpilot_ai_switches_total", help: "Requests answered by another provider than the first choice", labelNames: ["from", "to"] as const, registers });
export const providerWorks = new Gauge({ name: "jobpilot_ai_provider_works", help: "Whether a provider answers with the shared key", labelNames: ["provider"] as const, registers });
export const paymentCount = new Counter({ name: "jobpilot_payment_messages_total", help: "Messages from Stripe, by what became of them", labelNames: ["outcome"] as const, registers });
export const planUsers = new Gauge({ name: "jobpilot_plan_users", help: "Users per plan, and those on the free trial", labelNames: ["plan"] as const, registers });
export const activityCount = new Counter({ name: "jobpilot_activity_total", help: "What the activity record holds, by kind", labelNames: ["kind"] as const, registers });
export const limitCount = new Counter({ name: "jobpilot_limits_total", help: "Requests refused because there were too many", labelNames: ["limit"] as const, registers });
export const waitingWork = new Gauge({ name: "jobpilot_applications", help: "Applications by state", labelNames: ["state"] as const, registers });
export const oldestWaitingSeconds = new Gauge({ name: "jobpilot_oldest_waiting_seconds", help: "How long the application at the front has waited to be prepared or submitted", registers });
export const stepCount = new Gauge({ name: "jobpilot_steps", help: "Steps that are not done, by kind and status", labelNames: ["kind", "status"] as const, registers });
export const oldestOutboxSeconds = new Gauge({ name: "jobpilot_outbox_oldest_seconds", help: "How long the oldest due step has waited to be sent to the queue", registers });
export const partHealthy = new Gauge({ name: "jobpilot_part_healthy", help: "Whether a part the backend needs answers", labelNames: ["part"] as const, registers });

/** Measures one step of background work. */
export async function measureStep<T>(step: string, task: () => Promise<T>): Promise<T> {
  const stop = stepSeconds.startTimer({ step });
  try {
    const result = await task();
    stop({ outcome: "ok" });
    return result;
  } catch (error) {
    stop({ outcome: "failed" });
    throw error;
  }
}
