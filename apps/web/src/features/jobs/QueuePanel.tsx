import { QueueBestSchema, type QueueResult } from "@jobpilot/contracts";
import { ListPlus } from "lucide-react";
import { useState } from "react";
import { Button } from "../../components/Button.tsx";
import { Notice } from "../../components/Notice.tsx";
import { Panel } from "../../components/Panel.tsx";
import { TextField } from "../../components/TextField.tsx";
import type { useQueueJobs } from "../applications/applications.queries.ts";

const toNumber = (text: string) => (text.trim() ? Number(text) : Number.NaN);

export function QueuePanel({ queue, selected, onQueueSelected }: { queue: ReturnType<typeof useQueueJobs>; selected: number; onQueueSelected(): void }) {
  const [best, setBest] = useState("10");
  const [minScore, setMinScore] = useState("60");
  const input = QueueBestSchema.safeParse({ best: toNumber(best), minScore: toNumber(minScore) });
  const errorOf = (name: string, range: string) => (input.error?.issues.some((issue) => issue.path[0] === name) ? range : undefined);
  return (
    <Panel title="Prepare applications" description="JobPilot writes the documents and fills in the forms. Nothing is sent.">
      <form className="flex flex-wrap items-start gap-4" onSubmit={(event) => { event.preventDefault(); if (input.success) queue.mutate(input.data); }}>
        <div className="w-40"><TextField label="How many of the best" value={best} onChange={setBest} error={errorOf("best", "Enter a whole number from 1 to 1000")} /></div>
        <div className="w-40"><TextField label="Lowest match score" value={minScore} onChange={setMinScore} error={errorOf("minScore", "Enter a whole number from 0 to 100")} /></div>
        <div className="flex flex-wrap gap-3 sm:pt-6">
          <Button type="submit" primary icon={ListPlus} busy={queue.isPending} disabled={!input.success}>Queue the best</Button>
          {selected > 0 && <Button icon={ListPlus} disabled={queue.isPending} onClick={onQueueSelected}>Queue {selected} selected</Button>}
        </div>
      </form>
      {queue.error ? <Notice kind="bad">{queue.error.message}</Notice> : queue.data && <Notice kind={queue.data.queued ? "good" : "info"}>{describe(queue.data)}</Notice>}
      <a href="#/applications" className="justify-self-start text-accent hover:underline">See your applications</a>
    </Panel>
  );
}

function describe({ queued, overCompanyLimit, notAvailable }: QueueResult) {
  const jobs = (count: number) => `${count} ${count === 1 ? "job" : "jobs"}`;
  return [
    queued ? `${jobs(queued)} queued.` : "No jobs were queued.",
    overCompanyLimit && `${jobs(overCompanyLimit)} left out, because of the limit for each company in Settings.`,
    notAvailable && `${jobs(notAvailable)} left out, because they are closed or already have an application.`,
  ].filter(Boolean).join(" ");
}
