import type { ProviderState } from "@jobpilot/contracts";
import { CircleAlert, CircleCheck, CircleMinus, Clock, type LucideIcon } from "lucide-react";
import { timeAgo } from "../lib/dates.ts";

const LOOK: Record<ProviderState, { text: string; Icon: LucideIcon; color: string }> = {
  working: { text: "Working", Icon: CircleCheck, color: "text-good" },
  limited: { text: "Limited for now", Icon: Clock, color: "text-ink" },
  failing: { text: "Not working", Icon: CircleAlert, color: "text-bad" },
  "no key": { text: "No key", Icon: CircleMinus, color: "text-muted" },
};

/** The condition of an AI provider, in words and not only by colour. */
export function ProviderCondition({ state, reason, checkedAt }: { state: ProviderState; reason: string | null; checkedAt: string | null }) {
  const { text, Icon, color } = LOOK[state];
  return (
    <span className="grid gap-0.5 text-sm">
      <span className={`flex items-center gap-1.5 ${color}`}><Icon aria-hidden className="size-4 shrink-0" />{text}{checkedAt && <span className="text-muted">· checked {timeAgo(checkedAt)}</span>}</span>
      {reason && <span className="break-words text-muted">{reason}</span>}
    </span>
  );
}
