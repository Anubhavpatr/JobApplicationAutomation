/** One way to write text, so that "São Paulo", "sao paulo" and "SAO-PAULO" are the same. */
export const foldText = (text: string) =>
  text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
