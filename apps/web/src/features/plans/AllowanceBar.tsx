import { Notice } from "@jobpilot/ui";
import { useAllowance } from "./plans.queries.ts";

const WARN_AT = 80;
export const dayOf = (date: string) => new Date(date).toLocaleDateString("en", { day: "numeric", month: "long", year: "numeric" });

/** How much of the plan or the trial is used. */
export function AllowanceBar() {
  const { data } = useAllowance();
  if (!data || data.from === "nothing") return null;
  const { usedPercent, renewsAt, from } = data;
  const name = from === "trial" ? "Free trial" : "AI allowance this month";
  return (
    <div className="grid gap-2">
      <div className="flex flex-wrap justify-between gap-2"><span>{name}</span><span className="text-muted tabular-nums">{usedPercent}% used{renewsAt && `, renews on ${dayOf(renewsAt)}`}</span></div>
      <div role="progressbar" aria-label={name} aria-valuenow={usedPercent} aria-valuemin={0} aria-valuemax={100} className="h-2.5 overflow-hidden rounded-full border border-control">
        <div className={`h-full ${usedPercent >= WARN_AT ? "bg-warn" : "bg-accent"}`} style={{ width: `${usedPercent}%` }} />
      </div>
      {usedPercent >= WARN_AT && usedPercent < 100 && <Notice kind="info">Little of your allowance is left. When it is used up, the AI pauses. Nothing is lost.</Notice>}
    </div>
  );
}
