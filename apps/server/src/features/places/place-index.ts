import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { foldText } from "../../text/fold-text.ts";

export interface KnownPlace { key: string; label: string; name: string; kind: "country" | "region" | "city"; population: number }

const folder = path.join(path.dirname(fileURLToPath(import.meta.url)), "data");
const rows = (file: string) => readFileSync(path.join(folder, file), "utf8").replace(/\r?\n$/, "").split(/\r?\n/).map((line) => line.split("\t"));

/** Common short forms that the data does not contain. */
const COUNTRY_ALIASES: Record<string, string[]> = {
  US: ["usa", "u s", "u s a", "united states of america", "america"], GB: ["uk", "u k", "great britain", "england", "scotland", "wales", "northern ireland"],
  AE: ["uae"], KR: ["korea", "south korea"], CZ: ["czech republic"], NL: ["netherlands", "holland"], VN: ["viet nam"], TR: ["turkiye"],
};

const byKey = new Map<string, KnownPlace>();
const byName = new Map<string, KnownPlace[]>();
/** Codes such as "AU", "NSW" or "CA" are only recognised in capitals, since "in" and "de" are also words. */
const byCode = new Map<string, KnownPlace[]>();

function add(index: Map<string, KnownPlace[]>, name: string, place: KnownPlace) {
  if (!name) return;
  const list = index.get(name);
  if (!list) index.set(name, [place]);
  else if (!list.includes(place)) list.push(place);
}

const SAN_FRANCISCO = "5391959"; // "SF" is common in job adverts, but missing from the data

for (const [code, longCode, name] of rows("countries.tsv")) {
  const place: KnownPlace = { key: code, label: name, name, kind: "country", population: 0 };
  byKey.set(code, place);
  for (const alias of [foldText(name), ...(COUNTRY_ALIASES[code] ?? [])]) add(byName, alias, place);
  add(byCode, code, place);
  add(byCode, longCode, place);
}
for (const [key, name, plainName, abbreviation] of rows("regions.tsv")) {
  const country = byKey.get(key.slice(0, 2));
  if (!country) continue;
  const place: KnownPlace = { key, label: `${name}, ${country.name}`, name, kind: "region", population: 0 };
  byKey.set(key, place);
  add(byName, foldText(name), place);
  add(byName, foldText(plainName), place);
  if (abbreviation) add(byCode, abbreviation, place);
}
for (const [id, name, plainName, country, region, population, otherNames] of rows("cities.tsv")) {
  const parent = byKey.get(`${country}.${region}`);
  const place: KnownPlace = {
    key: `${country}.${region || "00"}.${id}`, name, kind: "city", population: Number(population),
    label: [name, parent && parent.name !== name ? parent.name : "", byKey.get(country)?.name].filter(Boolean).join(", "),
  };
  byKey.set(place.key, place);
  for (const alias of [name, plainName, ...otherNames.split("|")]) add(byName, foldText(alias), place);
  if (id === SAN_FRANCISCO) add(byCode, "SF", place);
  // A region has the population of its cities, so that larger ones are suggested first.
  if (parent) parent.population += place.population;
  byKey.get(country)!.population += place.population;
}

export const findPlace = (key: string) => byKey.get(key);

export function placesNamed(text: string): KnownPlace[] {
  const code = text.trim().replaceAll(".", "");
  return [...(byCode.get(code) ?? []), ...(byName.get(foldText(text)) ?? [])];
}

const names = [...byName.entries()];
const isCountry = (place: KnownPlace) => Number(place.kind === "country");

/** Suggestions while the user types: whole-name matches first, then countries, then larger places. */
export function searchPlaces(text: string, limit = 12): KnownPlace[] {
  const [wanted, ...context] = text.split(",").map(foldText);
  if (!wanted) return [];
  const best = new Map<KnownPlace, number>();
  for (const [name, places] of names) {
    if (!name.startsWith(wanted)) continue;
    for (const place of places) {
      // Cities have many little-known other names, so only a city's main name counts as a whole match.
      const whole = name === wanted && (place.kind !== "city" || foldText(place.name) === name);
      best.set(place, Math.min(whole ? 0 : 1, best.get(place) ?? 1));
    }
  }
  return [...best.entries()]
    .filter(([place]) => context.every((part) => foldText(place.label).includes(part)))
    .sort(([a, exactA], [b, exactB]) => exactA - exactB || isCountry(b) - isCountry(a) || b.population - a.population)
    .slice(0, limit).map(([place]) => place);
}
