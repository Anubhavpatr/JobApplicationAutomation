import type { FieldKind, FormField } from "@jobpilot/contracts";
import { countriesInText } from "../places/countries-in-text.ts";

export interface JobPlace { company: string; placeKeys: string[] }
export interface Scope { scope: string; /** For the user, such as "Australia". */ placeKeys?: string[] }
export const EVERYWHERE = "everywhere";
const COMPANY = "the company";

const escapePattern = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const naming = (company: string) => new RegExp(`(?<![\\p{L}\\p{N}])${escapePattern(company.trim())}(?![\\p{L}\\p{N}])`, "giu");

/** The question without the company's name, so that "Have you worked at Acme?" is asked once and not for every company. */
export const withoutCompany = (text: string, company: string) => (company.trim() ? text.replace(naming(company), COMPANY) : text);

/** The same for every way of writing one question. */
export const wordingOf = (text: string) => text.toLowerCase().replace(/[’']/g, "").replace(/[^\p{L}\p{N}+#$%]+/gu, " ").trim();

const DEPENDS = /^if (yes|no|so|not|other|applicable|you (answered|selected|chose))\b|^(please |kindly )?(explain|specify|elaborate|describe|provide (more |further )?(details?|information)|give (more |further )?details?)( (here|below|further|more|briefly|in detail|why|why not|or|and|if (yes|no|so|other|applicable)|your (answer|response|selection)))*$|^(other|details|more details|additional details|explanation|why|why not)( please (specify|explain))?$/;
const isFollowUp = (label: string) => DEPENDS.test(wordingOf(label));

/**
 * Puts the question that a follow-up belongs to in front of it. "If yes, please explain" means something else after each
 * question, so by itself its answer would be reused where it is wrong. Give it the whole form, in order.
 */
export function nameFollowUps(fields: FormField[]): FormField[] {
  let parent = "";
  return fields.map((field) => {
    if (isFollowUp(field.label)) return parent ? { ...field, label: `${parent} ${field.label}` } : field;
    if (!["resume", "cover_letter", "file"].includes(field.kind)) parent = field.label;
    return field;
  });
}

const WORK_PERMISSION = /authori[sz]|sponsor|\bvisas?\b|right to work|(working|work) rights|eligible to work|work permit|immigration|citizen|resident\b|residency/i;
const PLACE_BOUND = /relocat|commut|on.?site|in.?office|our .*office|office .*(days|location)|hybrid|currently (based|located|live|living|reside)|salary|compensation|remuneration|\bpay\b|day rate/i;
const IS_TEXT: FieldKind[] = ["text", "textarea", "typeahead"];

/**
 * Where an answer holds. A visa answer for Germany says nothing about India, and "Why this company?" has another answer
 * for each company. A place that is unclear stays its own scope, so it is never mixed up with another.
 */
export function scopeOf(field: Pick<FormField, "label" | "kind">, job: JobPlace, employers: string[]): Scope {
  if (isFollowUp(field.label)) return { scope: `company:${job.company.toLowerCase()}` }; // nothing says what it belongs to
  const countries = (keys: string[]) => [...new Set(keys.map((key) => key.split(".")[0]))].sort();
  const place = (keys: string[]): Scope => (keys.length ? { scope: `place:${keys.join("+")}`, placeKeys: keys } : { scope: `company:${job.company.toLowerCase()}` });
  if (WORK_PERMISSION.test(field.label)) {
    const named = countriesInText(field.label);
    return place(named.length ? named : countries(job.placeKeys));
  }
  if (PLACE_BOUND.test(field.label)) return place([...job.placeKeys].sort());
  if (withoutCompany(field.label, job.company) !== field.label) {
    const workedThere = employers.some((employer) => employer.toLowerCase().includes(job.company.toLowerCase()));
    if (IS_TEXT.includes(field.kind) || workedThere) return { scope: `company:${job.company.toLowerCase()}` };
  }
  return { scope: EVERYWHERE };
}

const same = (a: string, b: string) => wordingOf(a) === wordingOf(b) && wordingOf(a) !== "" || a.trim() === b.trim();

/** Fits an answer to what this form offers, or gives nothing if no choice clearly matches. */
export function fitToField(values: string[], field: Pick<FormField, "kind" | "options" | "multiple" | "maxLength">): string[] | undefined {
  if (!values.length) return undefined;
  if (!field.options.length) {
    const text = values.join(", ");
    return field.maxLength && text.length > field.maxLength ? undefined : [text];
  }
  if (values.length > 1 && !field.multiple) return undefined;
  const chosen = values.map((value) => {
    const exact = field.options.find((option) => same(option, value));
    if (exact || !/^(yes|no)$/i.test(value.trim())) return exact;
    // "Yes" fits "Yes, I live nearby", but only if one option starts that way.
    const starting = field.options.filter((option) => new RegExp(`^${value.trim()}\\b`, "i").test(option));
    return starting.length === 1 ? starting[0] : undefined;
  });
  return chosen.includes(undefined) ? undefined : [...new Set(chosen as string[])];
}

/** Details that decide an answer. Two questions with different ones are different, however alike they sound. */
export function haveSameDetails(a: string, b: string): boolean {
  const details = (text: string) => JSON.stringify([
    (text.match(/\d+/g) ?? []).sort(), (text.match(/\b(not|no|never|none|without|cannot|unable|except|\w+n['’]?t)\b/gi) ?? []).length % 2, countriesInText(text),
    /sponsor/i.test(text), /\b(future|expected|desired|will)\b/i.test(text), /\b(previous|former|last|ever)\w*\b/i.test(text), /\b(minimum|least)\b/i.test(text), /\b(maximum|most)\b/i.test(text),
  ]);
  return details(a) === details(b);
}
