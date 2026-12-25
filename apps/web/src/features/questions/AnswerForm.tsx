import { AnswerInputSchema, type Question } from "@jobpilot/contracts";
import { Save } from "lucide-react";
import { useId, type ReactNode } from "react";
import { Button } from "../../components/Button.tsx";
import { CONTROL } from "../../components/Field.tsx";
import { Notice } from "../../components/Notice.tsx";
import { setDraft, useDraft } from "../../lib/drafts.ts";
import { useSaveAnswer } from "./questions.queries.ts";

const MOST_BUTTONS = 8;

/** What is typed here is kept while other questions arrive, and when the user visits another page. */
export function AnswerForm({ question, label, onDone, children }: { question: Question; label: string; onDone?(): void; children?: ReactNode }) {
  const name = `question-${question.id}`;
  const save = useSaveAnswer(question.id);
  const values = useDraft<string[]>(name) ?? question.answer ?? [];
  const change = (next: string[]) => setDraft(name, next);
  const id = useId();
  const { text, help, options, multiple, kind } = question;
  const checked = AnswerInputSchema.safeParse({ values });
  const submit = () => {
    if (checked.success) save.mutate(checked.data.values, { onSuccess: () => { setDraft(name, undefined); onDone?.(); } });
  };
  const control = { id, "aria-describedby": help ? `${id}-help` : undefined };

  return (
    <form className="grid gap-3" onSubmit={(event) => { event.preventDefault(); submit(); }}>
      {options.length > 0 && options.length <= MOST_BUTTONS ? (
        <fieldset className="grid gap-2" aria-describedby={control["aria-describedby"]}>
          <legend className="mb-2 font-semibold break-words">{text}</legend>
          {options.map((option) => (
            <label key={option} className="flex items-start gap-2.5">
              <input type={multiple ? "checkbox" : "radio"} name={id} checked={values.includes(option)} className="mt-1 size-4 shrink-0 accent-accent"
                onChange={(e) => change(!multiple ? [option] : e.target.checked ? [...values, option] : values.filter((value) => value !== option))} />
              <span className="min-w-0 break-words">{option}</span>
            </label>
          ))}
        </fieldset>
      ) : (
        <div className="grid gap-1.5">
          <label htmlFor={id} className="font-semibold break-words">{text}</label>
          {options.length ? (
            <select {...control} multiple={multiple} value={multiple ? values : values[0] ?? ""} onChange={(e) => change([...e.target.selectedOptions].map((option) => option.value).filter(Boolean))} className={`${CONTROL} ${multiple ? "min-h-40" : ""}`}>
              {!multiple && <option value="">Choose…</option>}
              {options.map((option) => <option key={option}>{option}</option>)}
            </select>
          ) : kind === "textarea"
            ? <textarea {...control} value={values[0] ?? ""} onChange={(e) => change([e.target.value])} className={`${CONTROL} field-sizing-content min-h-24 resize-y py-2`} />
            : <input {...control} value={values[0] ?? ""} onChange={(e) => change([e.target.value])} autoComplete="off" className={CONTROL} />}
        </div>
      )}
      {help && <p id={`${id}-help`} className="text-sm break-words whitespace-pre-line text-muted">{help}</p>}
      {children}
      {question.suggestion && !question.answer && (
        <div className="grid justify-items-start gap-2 rounded-md bg-page p-3 text-sm">
          <p className="break-words whitespace-pre-line"><span className="text-muted">Suggested by AI, please check: </span>{question.suggestion}</p>
          <button type="button" className="min-h-8 font-semibold text-accent hover:underline" onClick={() => change(multiple ? options.filter((option) => question.suggestion.split(", ").includes(option)) : [question.suggestion])}>Use this<span className="sr-only"> suggestion</span></button>
        </div>
      )}
      {save.error && <Notice kind="bad">{save.error.message}</Notice>}
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" primary icon={Save} busy={save.isPending} disabled={!checked.success}>{label}</Button>
        {onDone && <button type="button" onClick={() => { setDraft(name, undefined); onDone(); }} className="min-h-10 px-2 text-accent hover:underline">Cancel</button>}
      </div>
    </form>
  );
}
