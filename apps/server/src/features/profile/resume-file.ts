import path from "node:path";
import mammoth from "mammoth";
import { extractText, getDocumentProxy } from "unpdf";
import { UserFacingError } from "../../errors/user-facing-error.ts";

const readers: Record<string, (data: Buffer) => Promise<string>> = {
  ".pdf": async (data) => (await extractText(await getDocumentProxy(new Uint8Array(data)), { mergePages: true })).text,
  ".docx": async (data) => (await mammoth.extractRawText({ buffer: data })).value,
  ".txt": async (data) => data.toString("utf8"),
  ".md": async (data) => data.toString("utf8"),
};
const SHORTEST_RESUME = 80;

export async function readResumeFile(fileName: string, data: Buffer): Promise<string> {
  const read = readers[path.extname(fileName).toLowerCase()];
  if (!read) throw new UserFacingError("Use a PDF, DOCX, TXT or MD file.");
  let text: string;
  try {
    text = (await read(data)).trim();
  } catch {
    throw new UserFacingError("This file could not be opened. It may be damaged or password protected.");
  }
  if (text.length < SHORTEST_RESUME) throw new UserFacingError("Almost no text was found. If this is a scanned document, upload a version with selectable text.");
  return text;
}
