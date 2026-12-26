import type { ModelEntry } from "@jobpilot/contracts";
import type { TokenUse } from "../../integrations/ai/ai-provider.ts";

/** Claude charges this much of the normal price for what it writes into its cache. No other provider reports such tokens. */
const WRITTEN = 1.25;

export type Price = Pick<ModelEntry, "inputPrice" | "cachedPrice" | "outputPrice">;
/** In millionths of a US dollar: a price per million tokens is the same number per token in that unit. */
export const costOf = ({ input, cached, written, output }: TokenUse, { inputPrice, cachedPrice, outputPrice }: Price) =>
  Math.ceil(Number(((input + written * WRITTEN) * inputPrice + cached * cachedPrice + output * outputPrice).toFixed(6)));
