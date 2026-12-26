import type { ProviderId } from "@jobpilot/contracts";
import { Button, Notice } from "@jobpilot/ui";
import { PlugZap } from "lucide-react";
import { useModels } from "./settings.queries.ts";

export function ConnectionTest({ provider, edited, onSave }: { provider: ProviderId; edited: boolean; onSave(): Promise<boolean> }) {
  const models = useModels(provider);
  async function test() {
    if (edited && !(await onSave())) return; // the backend tests what is saved
    await models.refetch();
  }
  return (
    <div className="flex flex-wrap items-center gap-3 border-t border-line pt-4">
      <Button icon={PlugZap} busy={models.isFetching} onClick={() => void test()}>{edited ? "Save and test connection" : "Test connection"}</Button>
      {!models.isFetching && (models.error ? <Notice kind="bad">{models.error.message}</Notice>
        : models.data && <Notice kind="good">{`Connected. ${models.data.models.length} models are available.`}</Notice>)}
    </div>
  );
}
