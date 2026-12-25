import type { Job } from "@jobpilot/contracts";
import { ChevronDown, ExternalLink } from "lucide-react";
import { useId, useState } from "react";
import { Loading } from "../../components/Loading.tsx";
import { timeAgo } from "../../lib/dates.ts";
import { StateLabel } from "../applications/StateLabel.tsx";
import { useJob } from "./jobs.queries.ts";

const SKILLS_SHOWN = 8;

export function JobRow({ job, selected, onSelect }: { job: Job; selected: boolean; onSelect?(on: boolean): void }) {
  const [open, setOpen] = useState(false);
  const detailId = useId();
  return (
    <li className="grid gap-2 border-t border-line px-5 py-4 first:border-t-0">
      <div className="flex items-start gap-4">
        {onSelect && !job.applicationId && <input type="checkbox" checked={selected} onChange={(e) => onSelect(e.target.checked)} aria-label={`Select ${job.title} at ${job.company}`} className="mt-1 size-4.5 shrink-0 accent-accent" />}
        <div className="grid min-w-0 flex-1 gap-0.5">
          <h3 className="font-semibold break-words">{job.title}</h3>
          <p className="break-words text-muted">
            {[job.company, job.location || "No location given", job.remote && !/remote/i.test(job.location) && "Remote", job.publishedAt && `Posted ${timeAgo(job.publishedAt)}`].filter(Boolean).join(" · ")}
          </p>
        </div>
        <p className="shrink-0 text-right">
          {job.score === null ? <span className="text-sm text-muted">Not scored</span>
            : <><span className="sr-only">Match </span><span className="text-xl font-semibold tabular-nums">{job.score}</span><span className="text-sm text-muted"> / 100</span></>}
        </p>
      </div>
      {job.score !== null && <><Skills label="On your resume" skills={job.matchedSkills} /><Skills label="Not on your resume" skills={job.missingSkills} /></>}
      <div className="flex flex-wrap gap-x-5 gap-y-1">
        <button type="button" aria-expanded={open} aria-controls={detailId} onClick={() => setOpen(!open)} className="flex min-h-8 items-center gap-1.5 text-accent hover:underline">
          <ChevronDown aria-hidden className={`size-4 ${open ? "rotate-180" : ""}`} />{open ? "Hide description" : "Show description"}<span className="sr-only"> of {job.title}</span>
        </button>
        <a href={job.url} target="_blank" rel="noreferrer" className="flex min-h-8 items-center gap-1.5 text-accent hover:underline">
          <ExternalLink aria-hidden className="size-4" />Open the original<span className="sr-only"> advert for {job.title} in a new tab</span>
        </a>
        {job.applicationId && job.applicationState && <a href={`#/applications/${job.applicationId}`} className="flex min-h-8 items-center hover:underline"><span className="sr-only">Application for {job.title}: </span><StateLabel state={job.applicationState} /></a>}
      </div>
      <div id={detailId} hidden={!open}>{open && <Description id={job.id} />}</div>
    </li>
  );
}

function Skills({ label, skills }: { label: string; skills: string[] }) {
  if (!skills.length) return null;
  const more = skills.length - SKILLS_SHOWN;
  return <p className="text-sm break-words"><span className="text-muted">{label}: </span>{skills.slice(0, SKILLS_SHOWN).join(", ")}{more > 0 && ` and ${more} more`}</p>;
}

function Description({ id }: { id: number }) {
  const { data, error, refetch } = useJob(id);
  if (!data) return <Loading error={error} onRetry={refetch} />;
  return <div className="max-h-120 overflow-auto rounded-md bg-page p-4 break-words whitespace-pre-line" tabIndex={0} role="region" aria-label={`Description of ${data.title}`}>{data.description || "The advert has no description."}</div>;
}
