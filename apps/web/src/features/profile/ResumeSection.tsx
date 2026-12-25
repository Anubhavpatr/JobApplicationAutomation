import type { Resume } from "@jobpilot/contracts";
import { Panel } from "../../components/Panel.tsx";
import { TextField } from "../../components/TextField.tsx";
import type { ErrorOf } from "../../lib/use-form.ts";
import { EntryList, type EntryField } from "./EntryList.tsx";
import { LinesField } from "./LinesField.tsx";

const DATES: EntryField[] = [{ key: "start", label: "Start" }, { key: "end", label: "End", hint: "Leave empty if current." }];
const EXPERIENCE: EntryField[] = [{ key: "title", label: "Job title" }, { key: "company", label: "Company" }, { key: "location", label: "Location" }, ...DATES, { key: "bullets", label: "What you did", lines: true }];
const PROJECTS: EntryField[] = [{ key: "name", label: "Name" }, { key: "link", label: "Link" }, { key: "bullets", label: "Details", lines: true }];
const EDUCATION: EntryField[] = [{ key: "degree", label: "Degree" }, { key: "school", label: "School" }, ...DATES, { key: "details", label: "Details" }];

export function ResumeSection({ resume, errorOf, onChange }: { resume: Resume; errorOf: ErrorOf; onChange(resume: Resume): void }) {
  const change = (part: Partial<Resume>) => onChange({ ...resume, ...part });
  return (
    <>
      <Panel title="Summary and skills">
        <TextField label="Summary" multiline value={resume.summary} onChange={(summary) => change({ summary })} />
        <LinesField label="Skills" hint="One per line." value={resume.skills} onChange={(skills) => change({ skills })} />
        <LinesField label="Certifications" hint="One per line." value={resume.certifications} onChange={(certifications) => change({ certifications })} />
      </Panel>
      <EntryList title="Experience" single="role" fields={EXPERIENCE} entries={resume.experience} onChange={(experience) => change({ experience })}
        errorOf={(path) => errorOf(`resume.experience.${path}`)} create={() => ({ id: crypto.randomUUID(), title: "", company: "", location: "", start: "", end: "", bullets: [] })} />
      <EntryList title="Projects" single="project" fields={PROJECTS} entries={resume.projects} onChange={(projects) => change({ projects })}
        errorOf={(path) => errorOf(`resume.projects.${path}`)} create={() => ({ id: crypto.randomUUID(), name: "", link: "", bullets: [] })} />
      <EntryList title="Education" single="education" fields={EDUCATION} entries={resume.education} onChange={(education) => change({ education })}
        errorOf={(path) => errorOf(`resume.education.${path}`)} create={() => ({ degree: "", school: "", start: "", end: "", details: "" })} />
    </>
  );
}
