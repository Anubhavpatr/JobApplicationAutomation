import { useState } from "react";
import { TextField } from "../../components/TextField.tsx";

const toLines = (text: string) => text.split("\n").map((line) => line.trim()).filter(Boolean);

/** Edits a list as one item per line, keeping blank lines and spaces while the user is typing. */
export function LinesField({ label, hint, value, onChange }: { label: string; hint?: string; value: string[]; onChange(value: string[]): void }) {
  const [text, setText] = useState(value.join("\n"));
  const shown = toLines(text).join("\n") === value.join("\n") ? text : value.join("\n");
  return <TextField label={label} hint={hint} multiline value={shown} onChange={(next) => { setText(next); onChange(toLines(next)); }} />;
}
