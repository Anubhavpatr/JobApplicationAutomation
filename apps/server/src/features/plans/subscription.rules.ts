import type { ActivityKind } from "@jobpilot/contracts";

export interface Standing { status: "none" | "active" | "unpaid" | "ended"; plan: number | null; endsAt: Date | null }

const isPaying = ({ status }: Standing) => status === "active" || status === "unpaid";

/** What to record when Stripe says how a subscription stands now (SEC-7). Nothing if it stands as before. */
export function whatHappened(before: Standing, after: Standing): ActivityKind[] {
  if (!isPaying(after)) return isPaying(before) ? ["subscription ended"] : [];
  if (!isPaying(before)) return ["subscription started"];
  return [
    ...(before.plan === after.plan ? [] : ["subscription changed" as const]),
    ...(!before.endsAt && after.endsAt ? ["subscription cancelled" as const] : before.endsAt && !after.endsAt ? ["subscription continued" as const] : []),
  ];
}
