import { APPLICATIONS_PER_PAGE, type Application, type ApplicationState } from "@jobpilot/contracts";
import { useState } from "react";
import { CONTROL, Field } from "../../components/Field.tsx";
import { Loading } from "../../components/Loading.tsx";
import { Pages } from "../../components/Pages.tsx";
import { timeAgo } from "../../lib/dates.ts";
import { ApplicationPage } from "./ApplicationView.tsx";
import { useApplications, useWork } from "./applications.queries.ts";
import { StateLabel } from "./StateLabel.tsx";
import { STATE_ORDER, STATES } from "./states.ts";
import { WorkPanel } from "./WorkPanel.tsx";

export function ApplicationsPage({ id }: { id?: string }) {
  return id && /^\d+$/.test(id) ? <ApplicationPage id={Number(id)} /> : <ApplicationList />;
}

function ApplicationList() {
  const [page, setPage] = useState(1);
  const [state, setState] = useState<ApplicationState>();
  const work = useWork();
  const { data, error, refetch } = useApplications(page, state);
  const all = work.data ? Object.values(work.data.counts).reduce((sum, count) => sum + count, 0) : 0;
  return (
    <div className="grid gap-5">
      <h1 className="text-2xl font-semibold">Applications</h1>
      {work.data && <WorkPanel work={work.data} />}
      <div className="w-full sm:w-72">
        <Field label="Show">
          {(control) => (
            <select {...control} value={state ?? ""} onChange={(e) => { setState((e.target.value || undefined) as ApplicationState | undefined); setPage(1); }} className={CONTROL}>
              <option value="">All ({all})</option>
              {STATE_ORDER.filter((name) => name === state || (work.data?.counts[name] ?? 0) > 0).map((name) => <option key={name} value={name}>{STATES[name].label} ({work.data?.counts[name] ?? 0})</option>)}
            </select>
          )}
        </Field>
      </div>
      {!data ? <Loading error={error} onRetry={refetch} />
        : data.applications.length ? <ol className="rounded-lg border border-line bg-surface">{data.applications.map((application) => <Row key={application.id} application={application} />)}</ol>
        : <p className="text-muted">{state ? "No applications in this state." : <>No applications yet. Queue some in <a href="#/jobs" className="text-accent underline">Jobs</a>.</>}</p>}
      <Pages label="Pages of applications" page={page} pages={Math.ceil((data?.total ?? 0) / APPLICATIONS_PER_PAGE)} onPage={setPage} />
    </div>
  );
}

function Row({ application: { id, title, company, location, state, note, openQuestions, updatedAt } }: { application: Application }) {
  return (
    <li className="grid gap-1 border-t border-line px-5 py-3.5 first:border-t-0">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h2 className="min-w-0 font-semibold break-words"><a href={`#/applications/${id}`} className="text-accent hover:underline">{title}</a></h2>
        <StateLabel state={state} />
      </div>
      <p className="break-words text-muted">{[company, location, timeAgo(updatedAt)].filter(Boolean).join(" · ")}</p>
      {note && <p className="text-sm break-words">{note}</p>}
      {openQuestions > 0 && <p className="text-sm">{openQuestions} {openQuestions === 1 ? "question" : "questions"} to answer</p>}
    </li>
  );
}
