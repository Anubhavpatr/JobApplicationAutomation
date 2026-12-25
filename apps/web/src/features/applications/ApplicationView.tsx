import type { ApplicationDetail } from "@jobpilot/contracts";
import { ArrowLeft, Ban, ExternalLink, FileText, Image, Plus, RotateCw } from "lucide-react";
import { Button } from "../../components/Button.tsx";
import { Loading } from "../../components/Loading.tsx";
import { Notice } from "../../components/Notice.tsx";
import { Panel } from "../../components/Panel.tsx";
import { timeAgo } from "../../lib/dates.ts";
import { useAddSkill, useApplication, useApplicationAction } from "./applications.queries.ts";
import { StateLabel } from "./StateLabel.tsx";
import { ANSWER_LABELS } from "./states.ts";

const LINK = "inline-flex min-h-8 items-center gap-1.5 text-accent hover:underline";
const CAN_SKIP = ["queued", "needs_answers", "ready", "failed", "needs_you"];

export function ApplicationView({ id }: { id: number }) {
  const { data, error, refetch } = useApplication(id);
  return (
    <div className="grid gap-5">
      <a href="#/applications" className={`${LINK} justify-self-start`}><ArrowLeft aria-hidden className="size-4" />All applications</a>
      {data ? <Details application={data} /> : <Loading error={error} onRetry={refetch} />}
    </div>
  );
}

function Details({ application }: { application: ApplicationDetail }) {
  const { id, title, company, location, state, note, url, openQuestions, formProblems, letterProblems, resumeNotes } = application;
  const action = useApplicationAction(id);
  const file = (name: string) => `/api/applications/${id}/files/${name}`;
  return (
    <>
      <div className="grid gap-2">
        <h1 className="text-2xl font-semibold break-words">{title}</h1>
        <p className="break-words text-muted">{[company, location].filter(Boolean).join(" · ")}</p>
        <StateLabel state={state} />
        {note && <p className="break-words">{note}</p>}
        {openQuestions > 0 && <p><a href="#/questions" className="text-accent underline">Answer {openQuestions === 1 ? "1 question" : `${openQuestions} questions`}</a> to continue.</p>}
        <div className="flex flex-wrap items-center gap-3">
          <a href={url} target="_blank" rel="noreferrer" className={LINK}><ExternalLink aria-hidden className="size-4" />Open the job advert</a>
          {state === "failed" && <Button icon={RotateCw} busy={action.isPending} onClick={() => action.mutate("retry")}>Try again</Button>}
          {CAN_SKIP.includes(state) && <Button icon={Ban} disabled={action.isPending} onClick={() => { if (confirm("Skip this job? It cannot be queued again.")) action.mutate("skip"); }}>Skip this job</Button>}
        </div>
        {action.error && <Notice kind="bad">{action.error.message}</Notice>}
      </div>

      {(formProblems.length > 0 || letterProblems.length > 0) && (
        <Panel title="Needs a closer look"><ul className="grid list-disc gap-1.5 pl-5">{[...formProblems, ...letterProblems].map((problem) => <li key={problem} className="break-words">{problem}</li>)}</ul></Panel>
      )}

      {application.hasDocuments && (
        <Panel title="Documents" description="Written for this job from your resume.">
          <div className="flex flex-wrap gap-x-6 gap-y-1">
            <a href={file("resume")} target="_blank" rel="noreferrer" className={LINK}><FileText aria-hidden className="size-4" />Resume (PDF)</a>
            <a href={file("letter")} target="_blank" rel="noreferrer" className={LINK}><FileText aria-hidden className="size-4" />Cover letter (PDF)</a>
            {application.hasScreenshot && <a href={file("screenshot")} target="_blank" rel="noreferrer" className={LINK}><Image aria-hidden className="size-4" />Picture of the filled form</a>}
          </div>
          {resumeNotes.length > 0 && <ul className="grid list-disc gap-1 pl-5 text-sm text-muted">{resumeNotes.map((text) => <li key={text} className="break-words">{text}</li>)}</ul>}
        </Panel>
      )}
      <MissingSkills skills={application.missingSkills} />
      {application.answers.length > 0 && <Answers application={application} />}
      <Panel title="History">
        <ol className="grid gap-1.5">{application.events.map(({ at, message }, index) => <li key={index} className="break-words">{message} <span className="text-sm text-muted">{timeAgo(at)}</span></li>)}</ol>
      </Panel>
    </>
  );
}

function Answers({ application: { fields, answers } }: { application: ApplicationDetail }) {
  const labels = new Map(fields.map(({ key, label }) => [key, label]));
  return (
    <Panel title="Answers">
      <dl className="grid gap-4">
        {answers.map(({ key, values, source, evidence }) => (
          <div key={key} className="grid gap-0.5">
            <dt className="text-sm font-semibold break-words">{labels.get(key) ?? key}</dt>
            {values.length > 0 && <dd className="break-words whitespace-pre-line">{values.join(", ")}</dd>}
            <dd className={`text-sm break-words ${source === "draft" ? "font-semibold" : "text-muted"}`}>{ANSWER_LABELS[source]}{evidence && `: "${evidence}"`}</dd>
          </div>
        ))}
      </dl>
    </Panel>
  );
}

function MissingSkills({ skills }: { skills: string[] }) {
  const add = useAddSkill();
  if (!skills.length) return null;
  return (
    <Panel title="Skills this job wants that are not on your resume" description="Add one only if it is true. It is used for applications prepared from then on.">
      <div className="flex flex-wrap gap-2">
        {skills.map((skill) => (
          <button key={skill} type="button" disabled={add.isPending} onClick={() => { if (confirm(`Add ${skill} to your resume? Only do this if you have this skill.`)) add.mutate(skill); }}
            className="flex min-h-8 items-center gap-1.5 rounded-md border border-dashed border-control px-2.5 hover:border-ink">
            <Plus aria-hidden className="size-4 text-accent" /><span className="sr-only">Add </span>{skill}
          </button>
        ))}
      </div>
      {add.error ? <Notice kind="bad">{add.error.message}</Notice> : add.data && <Notice kind="good">{`${add.variables} is on your resume.`}</Notice>}
    </Panel>
  );
}
