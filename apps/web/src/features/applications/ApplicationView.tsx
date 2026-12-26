import type { ApplicationDetail, ProviderId } from "@jobpilot/contracts";
import { Notice } from "@jobpilot/ui";
import { ArrowLeft, ExternalLink, FileText, Plus, ShieldAlert } from "lucide-react";
import { Loading } from "../../components/Loading.tsx";
import { Panel } from "../../components/Panel.tsx";
import { timeAgo } from "../../lib/dates.ts";
import { PROVIDER_NAMES } from "../settings/provider-names.ts";
import { Actions } from "./Actions.tsx";
import { Answers } from "./Answers.tsx";
import { useAddSkill, useApplication } from "./applications.queries.ts";
import { CoverLetter } from "./CoverLetter.tsx";
import { StateLabel } from "./StateLabel.tsx";

const LINK = "inline-flex min-h-8 items-center gap-1.5 text-accent hover:underline";

export function ApplicationPage({ id }: { id: number }) {
  return (
    <div className="grid gap-5">
      <a href="#/applications" className={`${LINK} justify-self-start`}><ArrowLeft aria-hidden className="size-4" />All applications</a>
      <ApplicationView id={id} />
    </div>
  );
}

export function ApplicationView({ id }: { id: number }) {
  const { data, error, refetch } = useApplication(id);
  return data ? <Details key={id} application={data} /> : <Loading error={error} onRetry={refetch} />;
}

function Details({ application }: { application: ApplicationDetail }) {
  const { title, company, location, state, note, url, openQuestions, formProblems } = application;
  return (
    <>
      <div className="grid gap-2">
        <h1 className="text-2xl font-semibold break-words">{title}</h1>
        <p className="break-words text-muted">{[company, location].filter(Boolean).join(" · ")}</p>
        <div className="flex flex-wrap items-center gap-x-5">
          <StateLabel state={state} />
          <a href={url} target="_blank" rel="noreferrer" className={LINK}><ExternalLink aria-hidden className="size-4" />Job advert</a>
        </div>
        {note && <p className="rounded-md bg-warn px-4 py-3 break-words text-on-warn">{note}</p>}
        {openQuestions > 0 && <p><a href="#/questions" className="text-accent underline">Answer {openQuestions === 1 ? "1 question" : `${openQuestions} questions`}</a> to continue.</p>}
      </div>
      <Actions application={application} />
      {application.suspicious.length > 0 && (
        <Panel title="Check this one carefully" description={`Text in the ${application.suspicious.join(" and the ")} looks like orders to an AI. It was treated as plain text, but read the documents and answers closely before you approve them.`}><ShieldAlert aria-hidden className="size-5 text-bad" /></Panel>
      )}
      {formProblems.length > 0 && (
        <Panel title="Needs a closer look" description="JobPilot cannot send this form by itself, so you would finish it by hand.">
          <ul className="grid list-disc gap-1.5 pl-5">{formProblems.map((problem) => <li key={problem} className="break-words">{problem}</li>)}</ul>
        </Panel>
      )}
      <Answers application={application}>{application.hasDocuments && <CoverLetter application={application} />}</Answers>
      {application.hasDocuments && <Documents application={application} />}
      <MissingSkills skills={application.missingSkills} />
      {application.hasDocuments && <MadeFrom {...application.madeFrom} madeBy={application.madeBy} />}
      <Panel title="History">
        <ol className="grid gap-1.5">{application.events.map(({ at, message }, index) => <li key={index} className="break-words">{message} <span className="text-sm text-muted">{timeAgo(at)}</span></li>)}</ol>
      </Panel>
    </>
  );
}

function Documents({ application: { id, company, updatedAt, resumeNotes, hasScreenshot } }: { application: ApplicationDetail }) {
  const file = (name: string) => `/api/applications/${id}/files/${name}?version=${encodeURIComponent(updatedAt)}`;
  return (
    <Panel title="Resume and form" description="Written for this job from your resume.">
      {resumeNotes.length > 0 && <ul className="grid list-disc gap-1 pl-5 text-sm text-muted">{resumeNotes.map((text) => <li key={text} className="break-words">{text}</li>)}</ul>}
      <iframe src={file("resume")} title={`Resume for ${company}`} loading="lazy" className="hidden h-150 w-full rounded-md border border-line sm:block" />
      <div className="flex flex-wrap gap-x-6 gap-y-1">
        <a href={file("resume")} target="_blank" rel="noreferrer" className={LINK}><FileText aria-hidden className="size-4" />Resume (PDF)</a>
        <a href={file("letter")} target="_blank" rel="noreferrer" className={LINK}><FileText aria-hidden className="size-4" />Cover letter (PDF)</a>
      </div>
      {hasScreenshot && (
        <details>
          <summary className="min-h-8 cursor-pointer text-accent">Picture of the filled form</summary>
          <img src={file("screenshot")} alt="The filled form. Its answers are listed above." loading="lazy" className="mt-2 w-full rounded-md border border-line" />
        </details>
      )}
    </Panel>
  );
}

const WRITTEN: Record<string, string> = { documents: "Documents written by", answers: "Answers written by", help: "Help with answers by" };

/** The profile may have changed since. */
function MadeFrom({ resumeSavedAt, titles, places, madeBy }: ApplicationDetail["madeFrom"] & Pick<ApplicationDetail, "madeBy">) {
  const rows = [["Resume", resumeSavedAt ? `The version you saved ${timeAgo(resumeSavedAt)}` : ""], ["Job titles", titles.join(", ")], ["Places", places.join(", ")],
    ...madeBy.map(({ purpose, provider, model, switched }) => [WRITTEN[purpose] ?? purpose, `${PROVIDER_NAMES[provider as ProviderId]} ${model}${switched ? ", because your first choice could not be used" : ""}`])].filter(([, text]) => text);
  if (!rows.length) return null;
  return (
    <Panel title="Made from">
      <dl className="grid gap-x-6 gap-y-1.5 sm:grid-cols-[auto_1fr]">{rows.map(([name, text]) => <div key={name} className="contents"><dt className="text-muted">{name}</dt><dd className="break-words">{text}</dd></div>)}</dl>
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
