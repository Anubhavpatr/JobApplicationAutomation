import { OwnKeyInputSchema, type KeySource, type ProviderId } from "@jobpilot/contracts";
import { Button, Notice } from "@jobpilot/ui";
import { KeyRound, Trash2 } from "lucide-react";
import { useState, type FormEvent } from "react";
import { ConfirmPassword } from "../../components/ConfirmPassword.tsx";
import { TextField } from "../../components/TextField.tsx";
import { PROVIDER_NAMES } from "./provider-names.ts";
import { useRemoveKey, useSaveKey } from "./settings.queries.ts";

const STATUS: Record<KeySource, string> = { own: "Your key is saved.", shared: "You do not need one: JobPilot can use this provider for you.", none: "No key saved." };

/** Kept out of the shared draft on purpose: a typed key should not outlive this form. */
export function KeyForm({ provider, source, onBefore }: { provider: ProviderId; source: KeySource; /** Saves what the key belongs to. Without that, the key is not saved. */ onBefore?(): Promise<boolean> }) {
  const [key, setKey] = useState("");
  const [password, setPassword] = useState("");
  const [problems, setProblems] = useState<Record<string, string | undefined>>({});
  const save = useSaveKey(provider);
  const remove = useRemoveKey(provider);
  const error = save.error ?? remove.error;

  async function submit(event: FormEvent) {
    event.preventDefault();
    const result = OwnKeyInputSchema.safeParse({ key, password });
    setProblems(Object.fromEntries((result.error?.issues ?? []).map(({ path, message }) => [path[0], message])));
    if (!result.success || (onBefore && !(await onBefore()))) return;
    save.mutate(result.data, { onSuccess: () => setKey(""), onSettled: () => setPassword("") });
  }

  return (
    <form onSubmit={(event) => void submit(event)} className="grid gap-3">
      <TextField label={`${PROVIDER_NAMES[provider]} API key`} type="password" autoComplete="new-password" value={key} error={problems.key} onChange={setKey}
        hint={`${STATUS[source]} Keys are encrypted and never shown again.`} />
      {key && <ConfirmPassword value={password} error={problems.password} onChange={setPassword} />}
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" icon={KeyRound} busy={save.isPending}>{source === "own" ? "Replace key" : "Save key"}</Button>
        {source === "own" && <Button icon={Trash2} busy={remove.isPending} onClick={() => remove.mutate(undefined)}>Remove key</Button>}
        {error && <Notice kind="bad">{error.message}</Notice>}
      </div>
    </form>
  );
}
