import type { Answer, ApplicationState } from "@jobpilot/contracts";
import { Ban, CircleAlert, CircleCheck, CircleHelp, Clock, Eye, Hand, LoaderCircle, Send, type LucideIcon } from "lucide-react";

export const STATES: Record<ApplicationState, { label: string; Icon: LucideIcon; colour: string }> = {
  needs_answers: { label: "Needs answers", Icon: CircleHelp, colour: "text-on-warn" },
  ready: { label: "Ready for review", Icon: Eye, colour: "text-accent" },
  needs_you: { label: "Needs you", Icon: Hand, colour: "text-on-warn" },
  check_result: { label: "Check result", Icon: CircleAlert, colour: "text-on-warn" },
  preparing: { label: "Preparing", Icon: LoaderCircle, colour: "text-muted" },
  queued: { label: "Queued", Icon: Clock, colour: "text-muted" },
  approved: { label: "Approved", Icon: CircleCheck, colour: "text-muted" },
  submitting: { label: "Submitting", Icon: Send, colour: "text-muted" },
  submitted: { label: "Submitted", Icon: CircleCheck, colour: "text-good" },
  failed: { label: "Failed", Icon: CircleAlert, colour: "text-bad" },
  skipped: { label: "Skipped", Icon: Ban, colour: "text-muted" },
};
export const STATE_ORDER = Object.keys(STATES) as ApplicationState[];

export const ANSWER_LABELS: Record<Answer["source"], string> = {
  profile: "From your profile", saved: "Your saved answer", similar: "Your answer to a similar question", resume: "Found in your resume", draft: "Written by AI, please check", cover_letter: "Your cover letter", user: "Your change for this application", blank: "Left blank (optional)",
};
