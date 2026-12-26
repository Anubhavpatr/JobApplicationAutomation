import { TextField } from "./TextField.tsx";

/** Asks for the password before a sensitive action, in case someone else is at the screen. */
export function ConfirmPassword({ value, error, onChange }: { value: string; error?: string; onChange(value: string): void }) {
  return <TextField label="Your JobPilot password" type="password" autoComplete="current-password" value={value} error={error} onChange={onChange} hint="Asked again to make sure it is you." />;
}
