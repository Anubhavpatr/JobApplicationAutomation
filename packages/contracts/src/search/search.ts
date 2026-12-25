import { z } from "zod";
import { PlaceSchema } from "../places/places.ts";

const phrase = z.string().trim().min(1).max(80);

export const SearchPreferencesSchema = z.object({
  /** Only titles the user confirmed. None means every title is shown. */
  titles: z.array(phrase).max(30).default([]),
  excludedWords: z.array(phrase).max(50).default([]),
  /** In order of preference. None means anywhere. */
  places: z.array(PlaceSchema).max(30).default([
    { key: "AU.07.2158177", label: "Melbourne, Victoria, Australia" },
    { key: "AU", label: "Australia" },
  ]),
  remoteOnly: z.boolean().default(false),
  /** Remote jobs that name no place at all. */
  includeUnplacedRemote: z.boolean().default(false),
  /** 0 means any age. */
  maxAgeDays: z.number().int().min(0).max(365).default(0),
});
export type SearchPreferences = z.infer<typeof SearchPreferencesSchema>;

export const SearchViewSchema = z.object({
  preferences: SearchPreferencesSchema,
  suggestedTitles: z.array(z.string()),
  hasProfile: z.boolean(),
});
export type SearchView = z.infer<typeof SearchViewSchema>;
