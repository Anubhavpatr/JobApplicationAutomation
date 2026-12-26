import type { Answer, ApplicationDetail, FormField } from "@jobpilot/contracts";
import { Button, Notice } from "@jobpilot/ui";
import { Pencil, Save } from "lucide-react";
import { useState, type ReactNode } from "react";
import { AnswerInput } from "../../components/AnswerInput.tsx";
import { IconButton } from "../../components/IconButton.tsx";
import { Panel } from "../../components/Panel.tsx";
import { getDraft, setDraft, useDraft } from "../../lib/drafts.ts";
import { AnswerHelp } from "../answer-help/AnswerHelp.tsx";
import { useEditAnswer } from "./applications.queries.ts";
import { ANSWER_LABELS } from "./states.ts";

/** Written or matched by AI, so these deserve a closer look than facts and saved answers. */
const TO_CHECK: Answer["source"][] = ["draft", "similar", "resume"];

const draftName = (id: number, key: string) => `application-${id}-answer-${key}`;

/** The children are shown after what has to be checked, and before the answers that are certain. */
export function Answers({ application, children }: { application: ApplicationDetail; children?: ReactNode }) {
  const fields = new Map(application.fields.map((field) => [field.key, field]));
  const shown = application.answers.filter(({ source }) => source !== "cover_letter"); // shown as the letter itself
  const toCheck = shown.filter(({ source }) => TO_CHECK.includes(source));
  const others = shown.filter(({ source }) => !TO_CHECK.includes(source));
  const list = (answers: Answer[]) => <ul className="grid gap-4">{answers.map((answer) => <AnswerRow key={answer.key} application={application} answer={answer} field={fields.get(answer.key)} />)}</ul>;
  return (
    <>
      {toCheck.length > 0 && <Panel title="Answers to check" description="AI wrote or matched these. Make sure they are true.">{list(toCheck)}</Panel>}
      {children}
      {others.length > 0 && <Panel title="Other answers">{list(others)}</Panel>}
    </>
  );
}

function AnswerRow({ application, answer: { key, values, source, evidence }, field }: { application: ApplicationDetail; answer: Answer; field?: FormField }) {
  const [editing, setEditing] = useState(() => getDraft(draftName(application.id, key)) !== undefined);
  const label = field?.label ?? key;
  if (editing && field && application.state === "ready") return <li><EditAnswer application={application} field={field} values={values} onDone={() => setEditing(false)} /></li>;
  return (
    <li className="flex items-start gap-3">
      <div className="grid min-w-0 flex-1 gap-0.5">
        <p className="text-sm font-semibold break-words">{label}</p>
        {values.length > 0 && <p className="break-words whitespace-pre-line">{values.join(", ")}</p>}
        <p className="text-sm break-words text-muted">{ANSWER_LABELS[source]}{evidence && `: "${evidence}"`}</p>
      </div>
      {field && application.state === "ready" && <IconButton icon={Pencil} label={`Change the answer to ${label}`} onClick={() => setEditing(true)} />}
    </li>
  );
}

function EditAnswer({ application: { id, updatedAt, noHelpFor }, field, values, onDone }: { application: ApplicationDetail; field: FormField; values: string[]; onDone(): void }) {
  const name = draftName(id, field.key);
  const edited = useDraft<string[]>(name) ?? values;
  const edit = useEditAnswer(id);
  const helpAllowed = !noHelpFor.includes(field.key);
  const close = () => { setDraft(name, undefined); onDone(); };
  const given = edited.map((value) => value.trim()).filter(Boolean);
  return (
    <form className="grid gap-3 rounded-md bg-page p-4" onSubmit={(event) => { event.preventDefault(); edit.mutate({ key: field.key, values: given, updatedAt }, { onSuccess: close }); }}>
      <AnswerInput text={field.label} field={field} values={edited} onChange={(next) => setDraft(name, next)} />
      <p className="text-sm text-muted">For this application only. The form is filled in again and comes back to review.</p>
      {helpAllowed && <AnswerHelp about={{ application: id, key: field.key }} typed={edited} onUse={(next) => setDraft(name, next)} />}
      {edit.error && <Notice kind="bad">{edit.error.message}</Notice>}
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" primary icon={Save} busy={edit.isPending} disabled={field.required && !given.length}>Save change</Button>
        {!field.required && field.options.length > 0 && edited.length > 0 && <button type="button" onClick={() => setDraft(name, [])} className="min-h-10 px-2 text-accent hover:underline">Leave blank</button>}
        <button type="button" onClick={close} className="min-h-10 px-2 text-accent hover:underline">Cancel</button>
      </div>
    </form>
  );
}
