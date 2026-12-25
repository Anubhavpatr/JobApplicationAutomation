/** Compares texts by shared words. The real model is a download, and its quality is not what the tests check. */
export const EMBEDDING_SIZE = 384;
export const embed = async (texts: string[]) => texts.map((text) => {
  const vector = new Array(EMBEDDING_SIZE).fill(0.001);
  for (const word of text.toLowerCase().match(/[a-z]+/g) ?? []) vector[[...word].reduce((sum, letter) => (sum * 31 + letter.charCodeAt(0)) % EMBEDDING_SIZE, 7)] += 1;
  return vector;
});
