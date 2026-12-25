import type { Resume } from "@jobpilot/contracts";
import { resumeFacts } from "../text/resume-text.ts";
import { mentions, skillsIn } from "../text/skills.ts";

const NUMBER_WORDS = /^(two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|dozens?|hundreds?|thousands?|millions?|billions?)$/i;
/** Words that claim more responsibility or better results. A rewrite may not add them. */
const STRONG_CLAIMS = [
  /^(led|leads?|leading|leadership)$/, /^(manag(e|ed|es|ing|er))$/, /^(own(ed|s|ing|er|ership)?)$/, /^(architect(ed|ing|s)?)$/, /^(found(ed|er|ing)|co-?founded)$/, /^(direct(ed|ing|or))$/,
  /^(head(ed|ing))$/, /^(supervis(e|ed|ing|or))$/, /^(mentor(ed|ing|s)?)$/, /^(expert(ise)?|speciali[sz](ed|t|ing))$/, /^(doubled|tripled|halved)$/, /^(award(ed|s)?|certified|patent(ed|s)?)$/, /^(senior|principal|staff)$/,
];
/** Written with a capital anywhere, without naming anything. */
const ORDINARY = new Set(["i", "i'm", "i've", "i'd", "i'll"]);
/** The first word always has a capital, so it counts as a name unless it is one of these or ends like an ordinary word. */
const STARTERS = new Set(`a an the this that these those my our your their its it he she they we you as at in on with within without for from to of by after before during since while when where
  what who why how and but or so if because although though both each every all most many some several across through throughout among beyond alongside over under up between here there today now then once
  not no also too even just more less first last next being having would could should can may please dear thank thanks kind best yes
  built wrote made ran led grew cut kept took won brought gave drove set sold taught began found held met put saw spent spoke oversaw helped
  strong proven keen eager curious hands full-stack backend back-end frontend front-end software web mobile data product engineer developer designer analyst teams people customers users work`.split(/\s+/));
const ORDINARY_ENDING = /(ed|ing|ly|tion|sion|ment|ity|ness|ance|ence|ship|ful|ive|ous|able|ate|driven)$/;

const wordsOf = (text: string) => (text.replaceAll("’", "'").match(/[\p{L}\p{N}][\p{L}\p{N}+#./%&'-]*/gu) ?? []).map((word) => word.replace(/[./'-]+$/, "").replace(/'s$/, ""));

/**
 * What a text claims that the source does not state: numbers, names, skills, and words for more responsibility.
 * It cannot judge every sentence, so it is strict. A wrong alarm only means the original wording is kept.
 * Pass checkFirst = false for text where a sentence may well start with a word that the source does not have.
 */
export function findUnsupported(text: string, source: string, checkFirst = true): string[] {
  const known = new Set(wordsOf(source).flatMap((word) => [word.toLowerCase(), ...word.toLowerCase().split(/[/.&-]/)]));
  const isKnown = (word: string) => known.has(word) || word.split(/[/&-]/).every((part) => known.has(part));
  const found = new Set<string>();
  for (const sentence of text.split(/(?<=[.!?:;])\s+|\n+/)) {
    for (const [index, word] of wordsOf(sentence).entries()) {
      const lower = word.toLowerCase();
      const ordinary = ORDINARY.has(lower) || (index === 0 && (!checkFirst || STARTERS.has(lower) || ORDINARY_ENDING.test(lower) || isKnown(lower.replace(/s$/, ""))));
      const isName = /\p{Lu}/u.test(word.slice(1)) || (/^\p{Lu}/u.test(word) && !ordinary);
      if ((/\d/.test(word) || NUMBER_WORDS.test(word) || isName) && !isKnown(lower)) found.add(word);
      const claim = STRONG_CLAIMS.find((pattern) => pattern.test(lower));
      if (claim && ![...known].some((other) => claim.test(other))) found.add(word);
    }
  }
  for (const skill of skillsIn(text)) if (!skillsIn(source).includes(skill) && !mentions(source, skill)) found.add(skill);
  return [...found];
}

interface Rewritten { number: number; bullets: { source: number; text: string }[] }
export interface Tailored { summary: string; skills: string[]; roles: Rewritten[]; projects: Rewritten[] }

/** Builds the new resume from the master resume. The AI's wording is used only where every claim checks out. */
export function applyTailoring(master: Resume, tailored: Tailored): { resume: Resume; notes: string[] } {
  const notes: string[] = [];
  const rewrite = (original: string[], plan: Rewritten | undefined, name: string) => {
    const result: string[] = [];
    const used = new Set<number>();
    for (const { source, text } of plan?.bullets ?? []) {
      const own = original[source - 1];
      if (own === undefined || used.has(source)) continue;
      used.add(source);
      const unsupported = findUnsupported(text, own);
      if (unsupported.length) notes.push(`${name}: kept your wording for one point, because the rewrite added ${unsupported.join(", ")}.`);
      result.push(unsupported.length || !text.trim() ? own : text.trim());
    }
    // A role with almost nothing left would hide real experience.
    return result.length >= Math.min(2, original.length) ? result : original;
  };
  const own = new Map(master.skills.map((skill) => [skill.toLowerCase(), skill]));
  const wanted = tailored.skills.map((skill) => skill.trim());
  const invented = wanted.filter((skill) => skill && !own.has(skill.toLowerCase()));
  if (invented.length) notes.push(`Left out skills that are not in your resume: ${invented.join(", ")}.`);
  const summary = tailored.summary.trim();
  const unsupported = findUnsupported(summary, resumeFacts(master));
  if (unsupported.length) notes.push(`Kept your own summary, because the new one added ${unsupported.join(", ")}.`);
  return {
    notes,
    resume: {
      ...master,
      summary: summary && !unsupported.length ? summary : master.summary,
      skills: [...new Set([...wanted.flatMap((skill) => own.get(skill.toLowerCase()) ?? []), ...master.skills])],
      experience: master.experience.map((role, index) => ({ ...role, bullets: rewrite(role.bullets, tailored.roles.find(({ number }) => number === index + 1), role.company) })),
      projects: master.projects.map((project, index) => ({ ...project, bullets: rewrite(project.bullets, tailored.projects.find(({ number }) => number === index + 1), project.name) })),
    },
  };
}

export interface Sentence { text: string; about: "applicant" | "job" }
const ABOUT_ME = /\b(i|i've|i'm|my|me|mine)\b/i;
const EXPERIENCE = /\b(have|had|been|am|was|built|made|used|worked|developed|designed|created|delivered|wrote|ran|led|managed|experience|background|skills?|career|years?|expertise|knowledge|familiar|proficient|bring|brought)\b/i;

const escapePattern = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const APPLYING = /\b(appl(y|ying|ied|ication)|role|position|opening|vacancy|opportunity|join(ing)?|would|will|could|can|want|wish|hope|like|love|keen|eager|excite[ds]?|exciting|interest(s|ed|ing)?|forward|needs?|fits?|suits?|match(es)?|asks?|looking|appeals?|attracts?|drawn|admire|why)\b/i;

/** Whether a sentence only names the job applied for. "I worked at Acme" and "my time as a Platform Engineer" claim it as experience. */
function onlyNames(sentence: string, name: string): boolean {
  const claim = new RegExp([
    `\\b(worked|working|employed|interned|served|consulted|freelanced|contracted)\\b(?:(?!\\b(?:would|will|could|apply|applying|role|position)\\b)[^.,;])*\\b(at|for|with|by|as)\\s+(an?\\s+|the\\s+)?${escapePattern(name)}`,
    `\\b(was|were|been|am|i'm|became)\\s+(\\w+\\s+)?(at|with|an?|the)\\s+${escapePattern(name)}`,
    `\\b(time|years?|months|career|tenure|experience|background|internship|my (role|position|job|work))\\s+(at|with|as)\\s+(an?\\s+|the\\s+)?${escapePattern(name)}`,
    `\\b(joined|left)\\s+${escapePattern(name)}`,
  ].join("|"), "i");
  return APPLYING.test(sentence.replaceAll(name, " ")) && !claim.test(sentence);
}

/**
 * Checks text written for one job. What it says about the applicant must come from the resume. What it says about the
 * job may also come from the advert, and a sentence is only trusted to be about the job if it claims nothing personal.
 */
export function checkSentences(sentences: Sentence[], master: Resume, job: { company: string; title: string; description: string }): string[] {
  const facts = resumeFacts(master);
  const problems: string[] = [];
  for (const { text, about } of sentences) {
    const plain = text.replaceAll("’", "'");
    const personal = about === "applicant" || (ABOUT_ME.test(plain) && EXPERIENCE.test(plain));
    // Naming the job applied for is not a claim, even if the title contains a skill.
    const claims = [job.title, job.company].filter((name) => name && (!personal || onlyNames(plain, name))).reduce((rest, name) => rest.replaceAll(name, " "), text);
    const unsupported = findUnsupported(claims, personal ? facts : `${facts}\n${job.title}\n${job.company}\n${job.description}`, personal);
    if (unsupported.length) problems.push(`"${text.trim()}" says ${unsupported.join(", ")}, which ${personal ? "your resume does" : "neither your resume nor the advert does"} not mention.`);
  }
  return problems;
}
