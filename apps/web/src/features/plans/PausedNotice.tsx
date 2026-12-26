import { PauseCircle } from "lucide-react";
import { useAllowance } from "./plans.queries.ts";

/** On every page, because work that needs the AI waits until this is solved. */
export function PausedNotice() {
  const { data } = useAllowance();
  if (!data?.paused) return null;
  return (
    <p role="status" className="flex flex-wrap items-center justify-center gap-2 bg-warn px-4 py-2 text-on-warn">
      <PauseCircle aria-hidden className="size-4 shrink-0" />
      {data.from === "nothing" ? "The AI is paused, because you have no plan." : `The AI is paused, because your ${data.from === "trial" ? "free trial" : "allowance"} is used up.`} Everything else works.
      <a href="#/plan" className="font-semibold underline">See plans</a>
    </p>
  );
}
