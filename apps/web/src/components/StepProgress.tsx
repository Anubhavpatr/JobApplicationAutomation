import { Notice } from "@jobpilot/ui";
import type { FollowedStep } from "../lib/use-step.ts";

interface Props { work: Pick<FollowedStep<never>, "working" | "done" | "step" | "error">; /** Shown while it runs. */ working: string; done?: string }

/** Says how slow work is going: running, waiting for something, tried again, failed or done. */
export function StepProgress({ work: { working, done, step, error }, ...texts }: Props) {
  if (error) return <Notice kind="bad">{error.message}</Notice>;
  if (step?.status === "failed") return <Notice kind="bad">{step.reason ?? "This did not work. Try again."}</Notice>;
  if (step?.status === "waiting") return <Notice kind="bad">{`Waiting, and trying again soon. ${step.reason ?? ""}`}</Notice>;
  if (step?.status === "retrying" && step.reason) return <Notice kind="info">{`${step.reason} Trying again.`}</Notice>;
  if (working) return <Notice kind="info">{texts.working}</Notice>;
  return done && texts.done ? <Notice kind="good">{texts.done}</Notice> : null;
}
