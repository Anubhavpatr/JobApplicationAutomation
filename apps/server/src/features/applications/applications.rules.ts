import type { ApplicationState } from "@jobpilot/contracts";

/** The only changes of state that are allowed, as in section 6 of the spec. */
const NEXT: Record<ApplicationState, ApplicationState[]> = {
  queued: ["preparing", "skipped"],
  preparing: ["needs_answers", "ready", "failed", "queued"],
  needs_answers: ["queued", "skipped"],
  ready: ["approved", "queued", "skipped"],
  approved: ["submitting"],
  submitting: ["submitted", "needs_you", "check_result", "ready", "approved"], // approved only if Submit was not pressed
  needs_you: ["submitted", "skipped"],
  check_result: ["submitted", "needs_you"],
  failed: ["queued", "skipped"],
  submitted: [],
  skipped: [],
};

export const canMove = (from: ApplicationState, to: ApplicationState) => NEXT[from].includes(to);
export const statesBefore = (to: ApplicationState) => (Object.keys(NEXT) as ApplicationState[]).filter((from) => canMove(from, to));

interface Candidate { id: number; company: string }

/** Takes jobs in the given order, but never more per company than the limit, counting what is already there. */
export function chooseWithinLimit<Job extends Candidate>(jobs: Job[], perCompany: number, existing: Map<string, number>, wanted: number) {
  const used = new Map(existing);
  const chosen: Job[] = [];
  let overLimit = 0;
  for (const job of jobs) {
    if (chosen.length === wanted) break;
    const company = job.company.toLowerCase();
    const count = used.get(company) ?? 0;
    if (count >= perCompany) { overLimit++; continue; }
    used.set(company, count + 1);
    chosen.push(job);
  }
  return { chosen, overLimit };
}
