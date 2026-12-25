import { foldText } from "../../text/fold-text.ts";

/** Different spellings of the same thing in job titles. */
const SPELLINGS: [RegExp, string][] = [
  [/c\+\+/gi, " cplusplus "], [/\bc#/gi, " csharp "], [/\.net\b/gi, " dotnet "],
  [/\bfull[ -]stack\b/gi, "fullstack"], [/\bfront[ -]end\b/gi, "frontend"], [/\bback[ -]end\b/gi, "backend"], [/\bdev[ -]ops\b/gi, "devops"],
  [/\bsr\b/gi, "senior"], [/\bjr\b/gi, "junior"],
];

/** A job matches a title when it contains all of its words, in any order: "Engineer, Software" is a software engineer. */
export function titleWords(title: string): string[] {
  const text = SPELLINGS.reduce((current, [spelling, word]) => current.replace(spelling, word), title);
  return [...new Set(foldText(text).split(" ").filter(Boolean))];
}
