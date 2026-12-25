import { placesNamed } from "./place-index.ts";

const LONGEST_NAME = 4;
/** Other codes, such as IT and AI, are mostly ordinary abbreviations in running text. */
const CODES = new Set(["US", "USA", "UK", "UAE", "NZ"]);

/** The countries that a sentence names, as place keys. */
export function countriesInText(text: string): string[] {
  const words = text.replace(/\bU\.S\.(A\.)?/g, "US").replace(/\bU\.K\./g, "UK").match(/[\p{L}\p{N}]+/gu) ?? [];
  const found = new Set<string>();
  for (let start = 0; start < words.length; start++) {
    for (let length = 1; length <= Math.min(LONGEST_NAME, words.length - start); length++) {
      const name = words.slice(start, start + length).join(" ");
      if (name.length < 4 && !CODES.has(name)) continue;
      for (const place of placesNamed(name)) if (place.kind === "country") found.add(place.key);
    }
  }
  return [...found].sort();
}
