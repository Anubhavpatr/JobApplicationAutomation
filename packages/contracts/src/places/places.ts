import { z } from "zod";

/**
 * A place is identified by a key that starts with its country: "AU", "AU.07" (Victoria) or "AU.07.2158177"
 * (Melbourne). A key therefore contains every key that begins with it.
 */
export const PlaceSchema = z.object({ key: z.string().regex(/^[A-Z]{2}(\.[A-Za-z0-9]+(\.\d+)?)?$/), label: z.string().min(1).max(200) });
export type Place = z.infer<typeof PlaceSchema>;
export const PlaceListSchema = z.object({ places: z.array(PlaceSchema) });
