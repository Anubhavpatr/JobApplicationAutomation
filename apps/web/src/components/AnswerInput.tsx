import type { FormField } from "@jobpilot/contracts";
import { useId } from "react";
import { CONTROL } from "./Field.tsx";

const MOST_BUTTONS = 8;

type Shown = Pick<FormField, "help" | "kind" | "options" | "multiple">;
interface Props { text: string; field: Shown; values: string[]; onChange(values: string[]): void }

/** The control that suits a form's question: buttons for a few choices, a list for many, otherwise text. */
export function AnswerInput({ text, field: { help, kind, options, multiple }, values, onChange }: Props) {
  const id = useId();
  const control = { id, "aria-describedby": help ? `${id}-help` : undefined };
  const write = (value: string) => onChange(value ? [value] : []);
  return (
    <div className="grid gap-1.5">
      {options.length > 0 && options.length <= MOST_BUTTONS ? (
        <fieldset className="grid gap-2" aria-describedby={control["aria-describedby"]}>
          <legend className="mb-2 font-semibold break-words">{text}</legend>
          {options.map((option) => (
            <label key={option} className="flex items-start gap-2.5">
              <input type={multiple ? "checkbox" : "radio"} name={id} checked={values.includes(option)} className="mt-1 size-4 shrink-0 accent-accent"
                onChange={(e) => onChange(!multiple ? [option] : e.target.checked ? [...values, option] : values.filter((value) => value !== option))} />
              <span className="min-w-0 break-words">{option}</span>
            </label>
          ))}
        </fieldset>
      ) : (
        <>
          <label htmlFor={id} className="font-semibold break-words">{text}</label>
          {options.length ? (
            <select {...control} multiple={multiple} value={multiple ? values : values[0] ?? ""} onChange={(e) => onChange([...e.target.selectedOptions].map((option) => option.value).filter(Boolean))} className={`${CONTROL} ${multiple ? "min-h-40" : ""}`}>
              {!multiple && <option value="">Choose…</option>}
              {options.map((option) => <option key={option}>{option}</option>)}
            </select>
          ) : kind === "textarea"
            ? <textarea {...control} value={values[0] ?? ""} onChange={(e) => write(e.target.value)} className={`${CONTROL} field-sizing-content min-h-24 resize-y py-2`} />
            : <input {...control} value={values[0] ?? ""} onChange={(e) => write(e.target.value)} autoComplete="off" className={CONTROL} />}
        </>
      )}
      {help && <p id={`${id}-help`} className="text-sm break-words whitespace-pre-line text-muted">{help}</p>}
    </div>
  );
}
