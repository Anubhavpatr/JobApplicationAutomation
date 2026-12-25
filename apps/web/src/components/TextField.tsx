import { useId, type HTMLInputTypeAttribute } from "react";
import { CONTROL, Field } from "./Field.tsx";

interface Props {
  label: string; value: string; onChange(value: string): void; error?: string; hint?: string;
  type?: HTMLInputTypeAttribute; multiline?: boolean; placeholder?: string; autoComplete?: string; suggestions?: string[];
}

export function TextField({ label, value, onChange, error, hint, type = "text", multiline, placeholder, autoComplete = "off", suggestions }: Props) {
  const listId = useId();
  return (
    <Field label={label} hint={hint} error={error}>
      {(control) => multiline
        ? <textarea {...control} value={value} onChange={(e) => onChange(e.target.value)} className={`${CONTROL} field-sizing-content min-h-20 resize-y py-2`} />
        : (
          <>
            <input {...control} type={type} value={value} placeholder={placeholder} autoComplete={autoComplete}
              list={suggestions ? listId : undefined} onChange={(e) => onChange(e.target.value)} className={CONTROL} />
            {suggestions && <datalist id={listId}>{suggestions.map((item) => <option key={item} value={item} />)}</datalist>}
          </>
        )}
    </Field>
  );
}
