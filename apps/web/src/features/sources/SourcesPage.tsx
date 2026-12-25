import type { JobBoardId, Source, SourcesView } from "@jobpilot/contracts";
import { CircleAlert, RefreshCw } from "lucide-react";
import { useState } from "react";
import { Button } from "../../components/Button.tsx";
import { CONTROL, Field } from "../../components/Field.tsx";
import { Loading } from "../../components/Loading.tsx";
import { Notice } from "../../components/Notice.tsx";
import { Panel } from "../../components/Panel.tsx";
import { timeAgo } from "../../lib/dates.ts";
import { AddCompany } from "./AddCompany.tsx";
import { useCheckSources, useSources, useToggleSource } from "./sources.queries.ts";

const BOARD_NAMES: Record<JobBoardId, string> = { greenhouse: "Greenhouse", lever: "Lever", ashby: "Ashby" };

export function SourcesPage() {
  const { data, error, refetch } = useSources();
  return (
    <div className="grid gap-5">
      <h1 className="text-2xl font-semibold">Sources</h1>
      <AddCompany />
      {data ? <Companies view={data} /> : <Loading error={error} onRetry={refetch} />}
    </div>
  );
}

function Companies({ view: { sources, checking } }: { view: SourcesView }) {
  const [text, setText] = useState("");
  const check = useCheckSources();
  const toggle = useToggleSource();
  const shown = sources.filter((source) => source.company.toLowerCase().includes(text.trim().toLowerCase()));
  const failing = sources.filter((source) => source.enabled && source.problem).length;
  return (
    <Panel title={`${sources.length} companies`} description={checking ? "Checking for new jobs. The numbers update as each company is read." : failing ? `${failing} could not be read at the last check.` : "Jobs are checked on the schedule in Settings."}
      action={<Button icon={RefreshCw} busy={checking || check.isPending} onClick={() => check.mutate()}>Check now</Button>}>
      {(check.error ?? toggle.error) && <Notice kind="bad">{(check.error ?? toggle.error)!.message}</Notice>}
      <Field label="Find a company">{(control) => <input {...control} type="search" value={text} onChange={(e) => setText(e.target.value)} className={CONTROL} />}</Field>
      {shown.length === 0 ? <p className="text-muted">No company matches.</p> : (
        <ul>{shown.map((source) => <CompanyRow key={source.id} source={source} onToggle={(enabled) => toggle.mutate({ id: source.id, enabled })} />)}</ul>
      )}
    </Panel>
  );
}

function CompanyRow({ source: { company, board, enabled, openJobs, matchingJobs, checkedAt, problem }, onToggle }: { source: Source; onToggle(enabled: boolean): void }) {
  return (
    <li className="border-t border-line py-2.5">
      <label className="flex items-start gap-3">
        <input type="checkbox" checked={enabled} onChange={(e) => onToggle(e.target.checked)} className="mt-1 size-4 shrink-0 accent-accent" />
        <span className={`grid min-w-0 flex-1 gap-0.5 ${enabled ? "" : "text-muted"}`}>
          <span className="font-semibold break-words">{company}</span>
          <span className="text-sm text-muted">{BOARD_NAMES[board]} · {!enabled ? "Turned off" : checkedAt ? `Checked ${timeAgo(checkedAt)}` : "Not checked yet"}</span>
          {enabled && problem && <span className="flex items-start gap-1.5 text-sm text-bad"><CircleAlert aria-hidden className="mt-0.5 size-4 shrink-0" />{problem}</span>}
        </span>
        <span className="shrink-0 text-right text-sm tabular-nums"><span className="block font-semibold">{matchingJobs} matching</span><span className="text-muted">of {openJobs.toLocaleString("en")} open</span></span>
      </label>
    </li>
  );
}
