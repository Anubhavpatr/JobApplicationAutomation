import type { SearchView } from "@jobpilot/contracts";
import { Button } from "@jobpilot/ui";
import { Plus, Sparkles } from "lucide-react";
import { StepProgress } from "../../components/StepProgress.tsx";
import { useSuggestTitles } from "./jobs.queries.ts";
import { includes, PhraseList } from "./PhraseList.tsx";

export function TitleChoice({ view, onChange }: { view: SearchView; onChange(titles: string[]): void }) {
  const suggest = useSuggestTitles();
  const { titles } = view.preferences;
  const suggestions = view.suggestedTitles.filter((title) => !includes(titles, title));
  return (
    <div className="grid content-start gap-3">
      <PhraseList label="Job titles" phrases={titles} onChange={onChange}
        hint={titles.length ? "A job is shown when its title has all the words of one of these." : "No titles chosen, so jobs with any title are shown."} />
      {view.hasProfile ? (
        <div className="grid justify-items-start gap-2">
          {suggestions.length > 0 && <p className="text-sm text-muted">Suggested from your resume. Choose the ones you want:</p>}
          <div className="flex flex-wrap gap-2">
            {suggestions.map((title) => (
              <button key={title} type="button" onClick={() => onChange([...titles, title])} className="flex min-h-8 items-center gap-1.5 rounded-md border border-dashed border-control px-2.5 text-left hover:border-ink">
                <Plus aria-hidden className="size-4 shrink-0 text-accent" /><span className="sr-only">Add </span>{title}
              </button>
            ))}
          </div>
          <Button icon={Sparkles} busy={suggest.working} onClick={() => suggest.start(undefined)}>Suggest again with AI</Button>
          <StepProgress work={suggest} working="Looking for titles that fit your resume." />
        </div>
      ) : <p className="text-sm text-muted">Save your resume in <a href="#/profile" className="text-accent underline">Profile</a> to get suggested titles and match scores.</p>}
    </div>
  );
}
