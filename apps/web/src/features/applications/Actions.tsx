import type { ApplicationDetail } from "@jobpilot/contracts";
import { Button, Notice } from "@jobpilot/ui";
import { Ban, CircleCheck, CircleX, ExternalLink, RotateCw, Send } from "lucide-react";
import { useHasDrafts } from "../../lib/drafts.ts";
import { useApplicationAction, useApprove, useSetOutcome } from "./applications.queries.ts";

const CAN_SKIP = ["queued", "needs_answers", "ready", "failed", "needs_you"];

/** What the user can decide in the current state. The review page reacts to keys by pressing these buttons. */
export function Actions({ application: { id, state, updatedAt, formUrl } }: { application: ApplicationDetail }) {
  const action = useApplicationAction(id);
  const approve = useApprove(id);
  const outcome = useSetOutcome(id);
  const unsaved = useHasDrafts(`application-${id}-`) && state === "ready";
  const busy = action.isPending || approve.isPending || outcome.isPending;
  const error = approve.error ?? outcome.error ?? action.error;
  const byHand = state === "needs_you" || state === "check_result";
  return (
    <div className="grid gap-3">
      <div className="flex flex-wrap items-center gap-3">
        {state === "ready" && <Button primary icon={Send} data-action="approve" busy={approve.isPending} disabled={busy || unsaved} onClick={() => approve.mutate(updatedAt)}>Approve and send</Button>}
        {state === "needs_you" && (
          <a href={formUrl} target="_blank" rel="noreferrer" className="inline-flex min-h-10 items-center gap-2 rounded-md border border-accent bg-accent px-3.5 font-semibold text-on-accent hover:brightness-110">
            <ExternalLink aria-hidden className="size-4" />Open the form
          </a>
        )}
        {byHand && <Button icon={CircleCheck} disabled={busy} onClick={() => outcome.mutate(true)}>It was submitted</Button>}
        {state === "check_result" && <Button icon={CircleX} disabled={busy} onClick={() => outcome.mutate(false)}>It was not submitted</Button>}
        {state === "failed" && <Button icon={RotateCw} disabled={busy} onClick={() => action.mutate("retry")}>Try again</Button>}
        {CAN_SKIP.includes(state) && <Button icon={Ban} data-action="skip" disabled={busy} onClick={() => { if (confirm("Skip this job? It cannot be queued again.")) action.mutate("skip"); }}>Skip this job</Button>}
      </div>
      {state === "needs_you" && <p className="text-sm text-muted">With the JobPilot extension in Chrome, the form can be filled in for you there. You press Submit.</p>}
      {unsaved && <Notice kind="info">Save or cancel your change before approving.</Notice>}
      {error && <Notice kind="bad">{error.message}</Notice>}
    </div>
  );
}
