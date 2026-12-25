import type { ApplicationState } from "@jobpilot/contracts";
import { STATES } from "./states.ts";

export function StateLabel({ state }: { state: ApplicationState }) {
  const { label, Icon, colour } = STATES[state];
  return <span className={`inline-flex items-center gap-1.5 text-sm font-semibold ${colour}`}><Icon aria-hidden className="size-4 shrink-0" />{label}</span>;
}
