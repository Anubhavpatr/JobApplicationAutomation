import type { SearchView } from "@jobpilot/contracts";
import { CONTROL, Field } from "../../components/Field.tsx";
import { Notice } from "../../components/Notice.tsx";
import { Panel } from "../../components/Panel.tsx";
import { useChangePreferences } from "./jobs.queries.ts";
import { PhraseList } from "./PhraseList.tsx";
import { PlaceChoice } from "./PlaceChoice.tsx";
import { TitleChoice } from "./TitleChoice.tsx";

const AGES = [[0, "Any time"], [3, "Last 3 days"], [7, "Last 7 days"], [14, "Last 14 days"], [30, "Last 30 days"], [90, "Last 90 days"]] as const;

export function SearchPanel({ view, onChanged }: { view: SearchView; onChanged(): void }) {
  const { change: save, error } = useChangePreferences();
  const change: typeof save = (part) => { save(part); onChanged(); };
  const { preferences } = view;
  return (
    <Panel title="What you are looking for" description="Changes are saved straight away and update the list below.">
      {error && <Notice kind="bad">{`The last change was not saved. ${error.message}`}</Notice>}
      <div className="grid gap-x-8 gap-y-6 md:grid-cols-2">
        <TitleChoice view={view} onChange={(titles) => change({ titles })} />
        <PlaceChoice places={preferences.places} onChange={(places) => change({ places })} />
        <PhraseList label="Words to exclude" hint="Jobs with these words in the title are left out, such as intern." phrases={preferences.excludedWords} onChange={(excludedWords) => change({ excludedWords })} />
        <div className="grid content-start gap-3">
          <Field label="Posted">
            {(control) => (
              <select {...control} value={preferences.maxAgeDays} onChange={(e) => change({ maxAgeDays: Number(e.target.value) })} className={CONTROL}>
                {AGES.map(([days, label]) => <option key={days} value={days}>{label}</option>)}
              </select>
            )}
          </Field>
          <label className="flex items-center gap-2.5">
            <input type="checkbox" checked={preferences.remoteOnly} onChange={(e) => change({ remoteOnly: e.target.checked })} className="size-4 accent-accent" />Remote jobs only
          </label>
          <label className="flex items-start gap-2.5">
            <input type="checkbox" checked={preferences.includeUnplacedRemote} onChange={(e) => change({ includeUnplacedRemote: e.target.checked })} className="mt-1 size-4 accent-accent" />
            Also show remote jobs that do not say which country
          </label>
        </div>
      </div>
    </Panel>
  );
}
