/** Every country name, from the browser's own language data. */
const names = new Intl.DisplayNames("en", { type: "region", fallback: "none" });
const NOT_COUNTRIES = new Set(["EU", "EZ", "UN", "QO", "XA", "XB", "ZZ", "AC", "CP", "CQ", "DG", "EA", "IC", "TA"]);
const LETTERS = [..."ABCDEFGHIJKLMNOPQRSTUVWXYZ"];

export const COUNTRIES: string[] = [...new Set(LETTERS.flatMap((a) => LETTERS.flatMap((b) => {
  const code = a + b;
  // Codes for countries that no longer exist are rewritten by the browser to their successor.
  const current = Intl.getCanonicalLocales(`und-${code}`)[0] === `und-${code}`;
  const name = current && !NOT_COUNTRIES.has(code) ? names.of(code) : undefined;
  return name ? [name] : [];
})))].sort((a, b) => a.localeCompare(b));
