import type { FailedStep, StepKind } from "@jobpilot/contracts";
import { Button, Notice } from "@jobpilot/ui";
import { RotateCw } from "lucide-react";
import { timeAgo } from "../../lib/dates.ts";
import { useRetryStep } from "./admin.queries.ts";

const KINDS: Record<StepKind, string> = {
  read_form: "Reading a form", write_documents: "Writing a resume and letter", print_documents: "Making PDFs", choose_answers: "Choosing answers",
  fill_form: "Filling in a form", read_resume: "Reading a resume", suggest_titles: "Suggesting job titles", send_email: "Sending an email",
  suggest_answers: "Suggesting an answer", delete_account_data: "Deleting the files of a deleted account", sync_subscription: "Reading a subscription from Stripe",
};

export const FailedSteps = ({ steps }: { steps: FailedStep[] }) => <ul>{steps.map((step) => <Row key={step.id} step={step} />)}</ul>;

function Row({ step: { id, kind, account, attempts, error, reason, trace, failedAt } }: { step: FailedStep }) {
  const retry = useRetryStep();
  return (
    <li className="flex flex-wrap items-center justify-between gap-3 border-t border-line py-4">
      <div className="min-w-0">
        <p className="font-semibold">{KINDS[kind]}</p>
        <p className="break-words text-muted">{[account, `${attempts} ${attempts === 1 ? "attempt" : "attempts"}`, reason ?? error].filter(Boolean).join(" · ")}</p>
        <p className="text-sm text-muted">{timeAgo(failedAt)} · <span className="font-mono">{trace}</span></p>
      </div>
      <Button icon={RotateCw} busy={retry.isPending} onClick={() => retry.mutate(id)}>Try again<span className="sr-only"> ({KINDS[kind]}, number {id})</span></Button>
      {retry.error && <Notice kind="bad">{retry.error.message}</Notice>}
    </li>
  );
}
