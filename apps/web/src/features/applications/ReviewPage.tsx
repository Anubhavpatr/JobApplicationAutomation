import { ChevronLeft, ChevronRight } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Button } from "../../components/Button.tsx";
import { Loading } from "../../components/Loading.tsx";
import { ApplicationView } from "./ApplicationView.tsx";
import { useApplications } from "./applications.queries.ts";

const SETTING = "review-shortcuts";
const TYPING = "input:not([type=radio]):not([type=checkbox]), textarea, select";

/** One application after another. A decided one leaves the list, and the next takes its place. */
export function ReviewPage() {
  const { data, error, refetch } = useApplications(1, "ready");
  const [chosen, setChosen] = useState<number>();
  const [shortcuts, setShortcuts] = useState(() => localStorage.getItem(SETTING) !== "off");
  const position = useRef(0);
  const ready = data?.applications ?? [];
  const found = ready.findIndex(({ id }) => id === chosen);
  const index = found >= 0 ? found : Math.min(position.current, ready.length - 1);
  const current = ready[index]?.id;
  // Kept fixed, so that applications that become ready meanwhile do not replace the one being read.
  useEffect(() => { position.current = Math.max(0, index); setChosen(current); }, [index, current]);
  useEffect(() => { scrollTo(0, 0); }, [current]);

  const move = (step: number) => { const next = ready[index + step]; if (next) setChosen(next.id); };
  useEffect(() => {
    if (!shortcuts) return;
    const onKey = (event: KeyboardEvent) => {
      // Holding a key down must not approve one application after another.
      if (event.repeat || event.ctrlKey || event.altKey || event.metaKey || (event.target as HTMLElement).matches(TYPING)) return;
      const press = (action: string) => document.querySelector<HTMLButtonElement>(`main [data-action=${action}]`)?.click();
      const key = event.key.toLowerCase();
      if (key === "a") press("approve");
      else if (key === "s") press("skip");
      else if (key === "n") move(1);
      else if (key === "p") move(-1);
    };
    addEventListener("keydown", onKey);
    return () => removeEventListener("keydown", onKey);
  });

  if (!data) return <Loading error={error} onRetry={refetch} />;
  if (current === undefined) {
    return (
      <div className="grid gap-2">
        <h1 className="text-2xl font-semibold">Review</h1>
        <p role="status">Nothing to review right now. Queue jobs in <a href="#/jobs" className="text-accent underline">Jobs</a>, or see <a href="#/applications" className="text-accent underline">all applications</a>.</p>
      </div>
    );
  }
  return (
    <div className="grid gap-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p role="status" className="text-muted tabular-nums">{index + 1} of {data.total} to review</p>
        <div className="flex gap-2">
          <Button icon={ChevronLeft} disabled={index <= 0} onClick={() => move(-1)}>Previous</Button>
          <Button icon={ChevronRight} disabled={index >= ready.length - 1} onClick={() => move(1)}>Next</Button>
        </div>
      </div>
      <ApplicationView id={current} />
      <label className="flex items-start gap-2.5 text-sm text-muted">
        <input type="checkbox" checked={shortcuts} onChange={(e) => { setShortcuts(e.target.checked); localStorage.setItem(SETTING, e.target.checked ? "on" : "off"); }} className="mt-0.5 size-4 accent-accent" />
        Keyboard shortcuts: A approves and sends, S skips, N shows the next one, P the previous one
      </label>
    </div>
  );
}
