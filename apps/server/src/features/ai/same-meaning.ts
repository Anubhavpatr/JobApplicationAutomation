/** Words that only shape how a question is put. "What", "when", "who" and past tense are kept, since they change it. */
const PHRASING = new Set(`a an the of in with at for on and or to is are be do does have has had having hold possess can could would you your yours
  please any us how many much which experience experienced worked work working used use using completed describe tell about share give list state
  least more plus`.split(/\s+/));
/** With these, the order of the other words matters, as in "Java over Python". */
const ORDER_MATTERS = /\b(than|over|rather|instead|before|after|versus|vs|from)\b/i;
const NUMBERS = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten"];

/**
 * Similar vectors are not proof of the same meaning: "minimum experience" and "maximum experience" score 0.94, more
 * than some true rewordings. So two questions may share an answer only if their meaningful words are the same, and
 * only the phrasing around them differs. A wrong "no" merely costs one more AI request.
 */
export function meanTheSame(a: string, b: string): boolean {
  if (ORDER_MATTERS.test(a) || ORDER_MATTERS.test(b)) return false;
  const words = meaningfulWords(a);
  return words !== "" && words === meaningfulWords(b);
}

function meaningfulWords(text: string): string {
  const words = text.replace(/\bU\.?S\.?(?:A\.?)?(?![\p{L}])/gu, "usa").replace(/[’]/g, "'").toLowerCase()
    .replace(/\b(?:can't|cannot)\b/g, "can not").replace(/n't\b/g, " not").replace(/'s\b/g, "")
    .match(/[\p{L}\p{N}]+(?:[.'][\p{L}\p{N}]+)*(?:\+\+|#)?/gu) ?? [];
  const kept = words.map((word) => (NUMBERS.includes(word) ? String(NUMBERS.indexOf(word)) : word))
    .filter((word) => !PHRASING.has(word)).map((word) => (word.length > 3 ? word.replace(/(?<!s)s$/, "") : word));
  return [...new Set(kept)].sort().join(" ");
}
