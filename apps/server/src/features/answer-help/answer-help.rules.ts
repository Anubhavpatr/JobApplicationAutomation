import type { HelpChange, HelpModel, ModelEntry, ProviderChoice } from "@jobpilot/contracts";
import type { Candidate } from "../providers/providers.rules.ts";

const CHANGES: Record<HelpChange, string> = {
  shorter: "Make it clearly shorter: about half as long. Keep the strongest point.",
  longer: "Make it longer, with more detail from the resume. Do not repeat yourself.",
  simpler: "Say it in simpler words and shorter sentences.",
  "more formal": "Make the tone more formal, without becoming stiff.",
  different: "Write a clearly different answer: another example or another angle.",
};
export const instructionFor = (change: HelpChange | undefined) => (change ? CHANGES[change] : "");

/** Turns plain words into a provider and model. Nothing means that the user's usual choice applies. */
export function chooseModel(wanted: HelpModel, candidates: Candidate[], models: ModelEntry[]): ProviderChoice | undefined {
  if (wanted === "best") return { provider: "automatic" };
  if (wanted !== "fastest") return wanted;
  // Providers do not publish speed in a comparable way. Their small models are both the fastest and the cheapest.
  const usable = models.filter(({ provider }) => candidates.some((candidate) => candidate.provider === provider)).toSorted((a, b) => a.outputPrice - b.outputPrice);
  return usable[0] ? { provider: usable[0].provider, model: usable[0].model } : undefined;
}

/** What the applicant told us in this conversation. It counts as true, as their resume does. */
export const factsFrom = (wishes: string[]) => [...new Set(wishes.map((wish) => wish.trim()).filter(Boolean))].join("\n");
