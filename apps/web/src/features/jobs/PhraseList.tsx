import { Plus, X } from "lucide-react";
import { useState, type FormEvent } from "react";
import { Button } from "../../components/Button.tsx";
import { CONTROL, Field } from "../../components/Field.tsx";

interface Props { label: string; hint: string; phrases: string[]; onChange(phrases: string[]): void }

/** A list of short phrases, such as job titles, that can be added one at a time and removed. */
export function PhraseList({ label, hint, phrases, onChange }: Props) {
  const [text, setText] = useState("");
  const add = (event: FormEvent) => {
    event.preventDefault();
    const phrase = text.trim();
    if (phrase && !includes(phrases, phrase)) onChange([...phrases, phrase]);
    setText("");
  };
  return (
    <div className="grid content-start gap-2">
      <form onSubmit={add}>
        <Field label={label} hint={hint}>
          {(control) => (
            <div className="flex gap-2">
              <input {...control} value={text} maxLength={80} autoComplete="off" onChange={(e) => setText(e.target.value)} className={CONTROL} />
              <Button type="submit" icon={Plus} disabled={!text.trim()}>Add</Button>
            </div>
          )}
        </Field>
      </form>
      {phrases.length > 0 && (
        <ul aria-label={`${label}, chosen`} className="flex flex-wrap gap-2">
          {phrases.map((phrase) => (
            <li key={phrase} className="flex min-w-0 items-center gap-1 rounded-md border border-line bg-page pl-2.5">
              <span className="min-w-0 break-words">{phrase}</span>
              <button type="button" aria-label={`Remove ${phrase}`} title={`Remove ${phrase}`} onClick={() => onChange(phrases.filter((other) => other !== phrase))} className="grid size-8 place-items-center text-muted hover:text-ink">
                <X aria-hidden className="size-4" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export const includes = (phrases: string[], phrase: string) => phrases.some((other) => other.toLowerCase() === phrase.toLowerCase());
