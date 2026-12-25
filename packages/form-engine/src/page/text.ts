/** Text as a person reads it: without required marks and extra spaces. */
export const clean = (text: string | null | undefined) =>
  (text ?? "").replace(/[✱*]/g, " ").replace(/\((required|optional)\)/gi, " ").replace(/\s+/g, " ").trim();

export const sameText = (a: string, b: string) => clean(a).toLowerCase() === clean(b).toLowerCase();
