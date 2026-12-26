import type { Answer, Facts, FormField } from "@jobpilot/contracts";
import { fitToField, wordingOf } from "../questions/questions.rules.ts";

/** Only the user may answer these. The AI is never asked about them. */
const ONLY_THE_USER = /authori[sz]|sponsor|\bvisas?\b|right to work|work(ing)? rights|eligible to work|legally|citizen|resident|residency|nationalit|work permit|immigration|clearance|export control|salary|compensation|remuneration|\bpay\b|\brate\b|gender|\bsex(ual)?\b|pronoun|\brace\b|racial|ethnic|hispanic|latin[oax]|aboriginal|indigenous|torres strait|veteran|military|disab|neurodiver|lgbt|orientation|transgender|caregiver|religio|criminal|convict|felony|background check|police check|drug|non.?compete|non.?solicit|agreement|\bagree\b|consent|acknowledge|certify|confirm|attest|privacy|terms|\bage\b|\bold are you|18\+? years|years of age|date of birth|social security|passport|relative|family member|referred|government official|previously (worked|employed|applied|interviewed)|ever (worked|been employed|applied|interviewed)|notice period|start date|available to start|relocat|how did you (hear|find|learn|come)|where did you (hear|find)/i;
export const onlyTheUserMayAnswer = (field: Pick<FormField, "label" | "kind">) => field.kind === "checkbox" || ONLY_THE_USER.test(field.label);

/** Whether the user may ask for a suggestion. A list that only appears while typing cannot be matched by the AI. */
export const mayHelp = (field: Pick<FormField, "label" | "kind">) => !onlyTheUserMayAnswer(field) && !isFile(field) && field.kind !== "typeahead";

const OPEN_ENDED = /\bwhy\b|describe|tell (us|me)|what (excites|interests|motivates|attracts|draws|appeals|makes you)|\bhow (would|do|have|did) you\b|share (a|an|your|with)|an example|proud|resonates/i;
export const isOpenEnded = (field: Pick<FormField, "label" | "kind" | "options">) => !field.options.length && ["text", "textarea"].includes(field.kind) && OPEN_ENDED.test(field.label);

export const isFile = (field: Pick<FormField, "kind">) => ["resume", "cover_letter", "file"].includes(field.kind);

const FACTS: [RegExp, keyof Facts][] = [
  [/^(legal )?(first|given) names?$/, "firstName"], [/^(legal )?(last|family) name$|^surname$/, "lastName"],
  [/^(your )?(full |legal |full legal )?name$|^(legal )?first (and )?last name$/, "fullName"], [/^preferred (first )?name$/, "preferredName"],
  [/^(your )?e ?mail( address)?$/, "email"], [/^(your )?(mobile |cell |contact )?(phone|telephone|mobile)( number)?$/, "phone"],
  [/^(your )?linked ?in( (profile|url|link))*$/, "linkedin"], [/^(your )?git ?hub( (profile|url|link))*$/, "github"],
  [/^((personal |your )?website|portfolio|website (or )?portfolio|portfolio website|personal site)( (url|link))?$/, "website"],
  [/^(your )?(current )?(location|city)( city)?$|^where are you (currently )?(located|based|living)$/, "city"],
  [/^(current )?country( of residence)?$|^(what|which) (is your current country of residence|country (are you|do you) (currently )?(based|located|live|living|reside)( in)?)$/, "country"],
  [/^current (or (most recent|previous) )?(company|employer)( name)?$|^current most recent company( name)?$/, "currentCompany"], [/^current (or (most recent|previous) )?(job )?title$|^current most recent job title$/, "currentTitle"],
];

function factFor(name: keyof Facts, facts: Facts): string {
  const names = facts.fullName.trim().split(/\s+/);
  if (name === "firstName") return facts.firstName || (names.length > 1 ? names[0] : "");
  if (name === "lastName") return facts.lastName || (names.length > 1 ? names.at(-1)! : "");
  if (name === "preferredName") return facts.preferredName || facts.firstName;
  if (name === "city") return [facts.city, facts.city && facts.country].filter(Boolean).join(", ");
  return facts[name];
}

export function answerFromFacts(field: FormField, facts: Facts): Answer | undefined {
  const name = FACTS.find(([pattern]) => pattern.test(wordingOf(field.label)))?.[1];
  const fact = name && factFor(name, facts);
  if (!fact) return undefined;
  // Lists of dialling codes read "Australia +61".
  const withCode = name === "country" ? field.options.find((option) => wordingOf(option.replace(/\(?\+[\d\s-]+\)?/, "")) === wordingOf(fact)) : undefined;
  const values = withCode ? [withCode] : fitToField([fact], field);
  return values && { key: field.key, values, source: "profile" };
}

/** Whether a quote is really in the resume, whatever its spacing and punctuation. */
export const isQuoted = (quote: string, resume: string) => wordingOf(quote).length >= 3 && ` ${wordingOf(resume)} `.includes(` ${wordingOf(quote)} `);
