import { KeyInputSchema, type KeySource, type ProviderId } from "@jobpilot/contracts";
import { KeyRound, Trash2 } from "lucide-react";
import { useState, type FormEvent } from "react";
import { Button } from "../../components/Button.tsx";
import { Notice } from "../../components/Notice.tsx";
import { TextField } from "../../components/TextField.tsx";
import { PROVIDER_NAMES } from "./provider-names.ts";
import { useRemoveKey, useSaveKey } from "./settings.queries.ts";

const STATUS: Record<KeySource, string> = { dashboard: "A key is saved.", environment: "Using the key from your .env file.", none: "No key saved." };

/** Kept out of the shared draft on purpose: a typed key should not outlive this form. */
export function KeyForm({ provider, source }: { provider: ProviderId; source: KeySource }) {
  const [key, setKey] = useState("");
  const [problem, setProblem] = useState<string>();
  const save = useSaveKey(provider);
  const remove = useRemoveKey(provider);
  const error = save.error ?? remove.error;

  function submit(event: FormEvent) {
    event.preventDefault();
    const result = KeyInputSchema.safeParse({ key });
    setProblem(result.error?.issues[0].message);
    if (result.success) save.mutate(result.data.key, { onSuccess: () => setKey("") });
  }

  return (
    <form onSubmit={submit} className="grid gap-3">
      <TextField label={`${PROVIDER_NAMES[provider]} API key`} type="password" autoComplete="new-password" value={key} error={problem} onChange={setKey}
        hint={`${STATUS[source]} Keys are encrypted on this computer and never shown again.`} />
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" icon={KeyRound} busy={save.isPending}>{source === "dashboard" ? "Replace key" : "Save key"}</Button>
        {source === "dashboard" && <Button icon={Trash2} busy={remove.isPending} onClick={() => remove.mutate(undefined)}>Remove key</Button>}
        {error && <Notice kind="bad">{error.message}</Notice>}
      </div>
    </form>
  );
}
