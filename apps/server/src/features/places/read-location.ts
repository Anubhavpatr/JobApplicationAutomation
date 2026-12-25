import { findPlace, placesNamed, type KnownPlace } from "./place-index.ts";

/** Words around a place name that say nothing about where it is. */
const NOISE = /\b(fully|remote|hybrid|on[ -]?site|in[ -]office|office|offices|hq|headquarters|metropolitan|metro|greater|area|region|based|only|anywhere|within|cbd|multiple locations|various|flexible|home|from|work)\b/gi;
const SEPARATORS = /[;|/•\n]+|\s+(?:or|and)\s+|\s*&\s*/i;
const PARTS = /,|\s[-–—]\s|[()[\]:]/;
const SMALLEST_CITY_IN_A_PHRASE = 100_000;

interface Part { cities: KnownPlace[]; context: KnownPlace[]; used: boolean }

/** Finds the places named in a job's location text, as place keys. Unknown text is ignored, never guessed. */
export function readLocation(text: string): string[] {
  const keys = new Set<string>();
  // Names such as "Bosnia and Herzegovina" contain a separator, so try each line whole before splitting it.
  for (const line of text.replace(/\bANZ\b/g, "Australia; New Zealand").split(/[;|\n•]+/).map(spaceOutCodes)) {
    const whole = placesNamed(line).find((place) => place.kind === "country");
    if (whole) { keys.add(whole.key); continue; }
    for (const segment of line.split(SEPARATORS)) for (const key of readSegment(segment)) keys.add(key);
  }
  // "Australia" adds nothing when "Melbourne, Australia" is also listed.
  return [...keys].filter((key) => ![...keys].some((other) => other.startsWith(`${key}.`)));
}

/** Turns "US-CA-Menlo Park" into "US, CA, Menlo Park". Other hyphens belong to names, as in "Stratford-upon-Avon". */
const spaceOutCodes = (line: string) => (/^\s*[A-Z]{2}-\S/.test(line) ? line.replaceAll("-", ", ") : line);

function readSegment(segment: string): string[] {
  const parts = segment.split(PARTS).flatMap(toParts);
  const found: KnownPlace[] = [];
  // Read names that can only be cities first, so that "New York" can explain "Buffalo, New York".
  const cityParts = parts.filter((part) => part.cities.length).sort((a, b) => Number(a.context.length > 0) - Number(b.context.length > 0));
  for (const part of cityParts) {
    if (part.used) continue;
    const others = parts.filter((other) => other !== part && other.context.length);
    const agreeing = (city: KnownPlace) => others.filter((other) => other.context.some((place) => city.key.startsWith(`${place.key}.`)));
    const [best] = part.cities.map((city) => ({ city, agrees: agreeing(city) }))
      .sort((a, b) => b.agrees.length - a.agrees.length || b.city.population - a.city.population);
    // "Paris, TX" where no such city is known: trust the state, not the famous city of that name.
    const contradicted = !best.agrees.length && others.some((other) => !other.cities.length);
    if (contradicted) continue;
    found.push(best.city);
    part.used = true;
    for (const other of best.agrees) other.used = true;
  }
  const rest = parts.filter((part) => !part.used && part.context.length);
  const countries = rest.flatMap((part) => part.context.filter((place) => place.kind === "country"));
  for (const part of rest) {
    const region = part.context.find((place) => place.kind === "region" && countries.some((country) => place.key.startsWith(`${country.key}.`)));
    const country = part.context.find((place) => place.kind === "country");
    // "Bay Area, CA, United States" is not the region of Bay in Somalia.
    if (!region && !country && countries.length) continue;
    // "Remote, IN" may be India or Indiana. Keeping both shows a job too many instead of hiding one.
    found.push(...(region ? [region] : part.context));
  }
  // With a region found, drop readings of the same text that it already explains.
  const regions = found.filter((place) => place.kind === "region");
  return found.filter((place) => !regions.some((region) => region !== place && region.key.startsWith(`${place.key}.`))).map((place) => place.key);
}

function toParts(raw: string): Part[] {
  const text = raw.replace(NOISE, " ").replace(/\s+/g, " ").trim().replace(/^[-–—\s]+|[-–—\s]+$/g, "");
  if (!text) return [];
  const whole = toPart(placesNamed(text));
  return whole ? [whole] : readPhrase(text.split(" "));
}

/** Reads text without commas, such as "Sydney Australia", taking the longest known name each time. */
function readPhrase(words: string[]): Part[] {
  const parts: Part[] = [];
  for (let start = 0; start < words.length;) {
    let length = Math.min(4, words.length - start);
    for (; length > 0; length--) {
      const places = placesNamed(words.slice(start, start + length).join(" ")).filter((place) => place.kind !== "city" || place.population >= SMALLEST_CITY_IN_A_PHRASE);
      const part = toPart(places);
      if (part) { parts.push(part); break; }
    }
    start += Math.max(length, 1);
  }
  return parts;
}

function toPart(places: KnownPlace[]): Part | undefined {
  if (!places.length) return undefined;
  return { cities: places.filter((place) => place.kind === "city"), context: places.filter((place) => place.kind !== "city"), used: false };
}

export const labelOf = (key: string) => findPlace(key)?.label ?? key;
