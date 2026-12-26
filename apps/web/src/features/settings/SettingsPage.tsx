import { SettingsSchema, type SettingsView } from "@jobpilot/contracts";
import { Loading } from "../../components/Loading.tsx";
import { SaveBar } from "../../components/SaveBar.tsx";
import { useForm } from "../../lib/use-form.ts";
import { AccountSection } from "../account/AccountSection.tsx";
import { ExtensionSection } from "../account/ExtensionSection.tsx";
import { AiSection } from "./AiSection.tsx";
import { ApplicationSection } from "./ApplicationSection.tsx";
import { KeyForm } from "./KeyForm.tsx";
import { ReuseSection } from "./ReuseSection.tsx";
import { useSaveSettings, useSettings } from "./settings.queries.ts";

export function SettingsPage() {
  const { data, error, refetch } = useSettings();
  return (
    <div className="grid gap-5">
      <h1 className="text-2xl font-semibold">Settings</h1>
      <div className="grid gap-5">{data ? <SettingsForm view={data} /> : <Loading error={error} onRetry={refetch} />}</div>
      <ExtensionSection />
      <AccountSection />
    </div>
  );
}

function SettingsForm({ view }: { view: SettingsView }) {
  const form = useForm("settings", view.settings, SettingsSchema);
  const save = useSaveSettings();
  const submit = () => form.submit(save.mutateAsync).catch(() => false /* shown by save.error */);
  const change = (part: Partial<typeof form.value>) => form.change({ ...form.value, ...part });
  const { provider } = form.value;
  return (
    <>
      <AiSection settings={form.value} edited={form.edited} errorOf={form.errorOf} onChange={change} onSave={submit}>
        <KeyForm key={provider} provider={provider} source={view.keys[provider]} />
      </AiSection>
      <ReuseSection settings={form.value} onChange={change} />
      <ApplicationSection settings={form.value} errorOf={form.errorOf} onChange={change} />
      <SaveBar label="Save settings" edited={form.edited} invalid={form.invalid} saving={save.isPending} saved={save.isSuccess} error={save.error}
        idle="All changes are saved." onSave={() => void submit()} />
    </>
  );
}
