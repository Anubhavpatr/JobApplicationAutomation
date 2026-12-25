import { JOBS_PER_PAGE, type SearchView } from "@jobpilot/contracts";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { useState } from "react";
import { Button } from "../../components/Button.tsx";
import { CONTROL, Field } from "../../components/Field.tsx";
import { Loading } from "../../components/Loading.tsx";
import { Notice } from "../../components/Notice.tsx";
import { useDelayed } from "../../lib/use-delayed.ts";
import { useJobs } from "./jobs.queries.ts";
import { JobRow } from "./JobRow.tsx";

const FEW_JOBS = 20;

export function JobList({ view, page, onPage }: { view: SearchView; page: number; onPage(page: number): void }) {
  const [text, setText] = useState("");
  const search = useDelayed(text.trim());
  const { data, error, refetch } = useJobs(page, search);
  const pages = Math.max(1, Math.ceil((data?.total ?? 0) / JOBS_PER_PAGE));
  const move = (next: number) => { onPage(next); document.getElementById("job-count")?.scrollIntoView({ block: "start" }); };
  return (
    <section aria-label="Matching jobs" className="grid gap-3">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <h2 id="job-count" role="status" className="scroll-mt-4 text-[17px] font-semibold">
          {data ? `${data.total.toLocaleString("en")} ${data.total === 1 ? "job" : "jobs"} found` : "Jobs"}
          {data && view.hasProfile && data.unscored > 0 && !data.problem && <span className="block text-sm font-normal text-muted">Scoring {data.unscored.toLocaleString("en")} of them…</span>}
        </h2>
        <div className="w-full sm:w-72">
          <Field label="Search in these jobs">
            {(control) => <input {...control} type="search" placeholder="Title or company" value={text} onChange={(e) => { setText(e.target.value); onPage(1); }} className={CONTROL} />}
          </Field>
        </div>
      </div>
      {data?.problem && <Notice kind="bad">{data.problem}</Notice>}
      {data && !search && data.total < FEW_JOBS && (
        <p className="rounded-md bg-warn px-4 py-3 text-on-warn">
          {data.total ? "Only a few jobs match." : "No jobs match."} Try more titles or places, or <a href="#/sources" className="underline">add companies that hire there</a>.
        </p>
      )}
      {!data ? <Loading error={error} onRetry={refetch} /> : data.jobs.length > 0 && (
        <ol className="rounded-lg border border-line bg-surface">{data.jobs.map((job) => <JobRow key={job.id} job={job} />)}</ol>
      )}
      {pages > 1 && (
        <nav aria-label="Pages of jobs" className="flex items-center justify-center gap-4">
          <Button icon={ChevronLeft} disabled={page <= 1} onClick={() => move(page - 1)}>Previous</Button>
          <span className="text-muted tabular-nums">Page {page} of {pages}</span>
          <Button icon={ChevronRight} disabled={page >= pages} onClick={() => move(page + 1)}>Next</Button>
        </nav>
      )}
    </section>
  );
}
