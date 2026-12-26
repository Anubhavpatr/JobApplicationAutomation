import { AnswerInputSchema, type Question } from "@jobpilot/contracts";
import { Button, Notice } from "@jobpilot/ui";
import { Save } from "lucide-react";
import type { ReactNode } from "react";
import { AnswerHelp } from "../answer-help/AnswerHelp.tsx";
import { AnswerInput } from "../../components/AnswerInput.tsx";
import { setDraft, useDraft } from "../../lib/drafts.ts";
import { useSaveAnswer } from "./questions.queries.ts";

/** What is typed here is kept while other questions arrive, and when the user visits another page. */
export function AnswerForm({ question, label, onDone, children }: { question: Question; label: string; onDone?(): void; children?: ReactNode }) {
  const name = `question-${question.id}`;
  const save = useSaveAnswer(question.id);
  const values = useDraft<string[]>(name) ?? question.answer ?? [];
  const change = (next: string[]) => setDraft(name, next);
  const { options, multiple, suggestion } = question;
  const checked = AnswerInputSchema.safeParse({ values });
  const submit = () => {
    if (checked.success) save.mutate(checked.data.values, { onSuccess: () => { setDraft(name, undefined); onDone?.(); } });
  };
  return (
    <form className="grid gap-3" onSubmit={(event) => { event.preventDefault(); submit(); }}>
      <AnswerInput text={question.text} field={question} values={values} onChange={change} />
      {children}
      {suggestion && !question.answer && (
        <div className="grid justify-items-start gap-2 rounded-md bg-page p-3 text-sm">
          <p className="break-words whitespace-pre-line"><span className="text-muted">Suggested by AI, please check: </span>{suggestion}</p>
          <button type="button" className="min-h-8 font-semibold text-accent hover:underline" onClick={() => change(multiple ? options.filter((option) => suggestion.split(", ").includes(option)) : [suggestion])}>Use this<span className="sr-only"> suggestion</span></button>
        </div>
      )}
      {question.helpAllowed && <AnswerHelp about={{ question: question.id }} typed={values} onUse={change} />}
      {save.error && <Notice kind="bad">{save.error.message}</Notice>}
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" primary icon={Save} busy={save.isPending} disabled={!checked.success}>{label}</Button>
        {onDone && <button type="button" onClick={() => { setDraft(name, undefined); onDone(); }} className="min-h-10 px-2 text-accent hover:underline">Cancel</button>}
      </div>
    </form>
  );
}
