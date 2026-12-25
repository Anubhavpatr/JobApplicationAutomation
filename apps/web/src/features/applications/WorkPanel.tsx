import type { Work } from "@jobpilot/contracts";
import { Pause, Play } from "lucide-react";
import { Button } from "../../components/Button.tsx";
import { Notice } from "../../components/Notice.tsx";
import { useSetPaused } from "./applications.queries.ts";

export function WorkPanel({ work }: { work: Work }) {
  const setPaused = useSetPaused();
  const { queued, preparing, needs_answers: needAnswers, submitting, approved, ready, needs_you: needYou, check_result: unclear } = work.counts;
  const status = work.paused ? `Paused. ${queued + approved} waiting.` : preparing + queued + submitting + approved ? `Preparing ${preparing}, sending ${submitting}, ${queued + approved} waiting.` : "Nothing is being prepared or sent.";
  return (
    <section aria-label="Work" className="grid gap-3 rounded-lg border border-line bg-surface p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p role="status">{status}</p>
        <Button icon={work.paused ? Play : Pause} busy={setPaused.isPending} onClick={() => setPaused.mutate(!work.paused)}>{work.paused ? "Resume" : "Pause"}</Button>
      </div>
      {setPaused.error && <Notice kind="bad">{setPaused.error.message}</Notice>}
      {work.waitingFor && !work.paused && <Notice kind="bad">{`Waiting, and trying again soon. ${work.waitingFor}`}</Notice>}
      {ready > 0 && <p><a href="#/review" className="font-semibold text-accent underline">Review {ready === 1 ? "1 application" : `${ready} applications`}</a></p>}
      {needYou + unclear > 0 && <p className="rounded-md bg-warn px-4 py-3 text-on-warn">{needYou + unclear === 1 ? "1 application needs" : `${needYou + unclear} applications need`} you to finish or check the result. Choose "Needs you" or "Check result" below.</p>}
      {needAnswers > 0 && (
        <p className="rounded-md bg-warn px-4 py-3 text-on-warn">
          {needAnswers === 1 ? "1 application is" : `${needAnswers} applications are`} waiting for your answers. <a href="#/questions" className="underline">Answer the questions</a>
        </p>
      )}
    </section>
  );
}
