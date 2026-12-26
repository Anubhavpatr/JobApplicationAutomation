import pino from "pino";
import { environment } from "../config/environment.ts";
import { currentContext, type Context } from "./context.ts";

/** Everything a log may contain besides its fixed sentence. IDs, sizes and reasons, never content (OBS, section 7 of STANDARDS.md). */
const FIELDS = [
  "trace", "account", "application", "step", "status", "durationMs", "attempt", "count", "provider", "model", "service", "operation",
  "method", "route", "source", "reason", "error", "code", "at", "cause",
] as const;
type Field = (typeof FIELDS)[number];
export type Fields = { [Name in Exclude<Field, keyof Context | "error" | "code" | "at" | "cause">]?: string | number | boolean } & Partial<Context>;
const LONGEST = 200;

/** Lets through only the known names, and only short plain values, whatever a caller passes. */
export function allowedFields(fields: object): Record<string, string | number | boolean> {
  const allowed: [string, string | number | boolean][] = [];
  for (const [name, value] of Object.entries(fields)) {
    if (!(FIELDS as readonly string[]).includes(name)) continue;
    if (typeof value === "string") allowed.push([name, value.slice(0, LONGEST)]);
    else if (typeof value === "number" || typeof value === "boolean") allowed.push([name, value]);
  }
  return Object.fromEntries(allowed);
}

/** The kind and place of an error. Not its message, because Postgres and providers put personal data into theirs. */
export function describeError(error: unknown): Record<string, string> {
  if (!(error instanceof Error)) return { error: typeof error };
  const code = (error as { code?: unknown }).code ?? (error as { status?: unknown }).status;
  const place = error.stack?.split("\n").find((line) => /apps[\\/]server[\\/]src/.test(line))?.match(/src[\\/][^)]*/)?.[0].replaceAll("\\", "/");
  const { error: cause, code: causeCode } = error.cause ? describeError(error.cause) : {};
  return { error: error.name, ...(code === undefined ? {} : { code: String(code) }), ...(place ? { at: place } : {}), ...(cause ? { cause: [cause, causeCode].filter(Boolean).join(" ") } : {}) };
}

const LEVELS: Record<number, string> = { 20: "", 30: "", 40: "Warning: ", 50: "Error: " };
/** One readable line for the person at the terminal. */
function forTerminal(line: string): string {
  const { level, time, msg, pid: _, hostname: __, ...fields } = JSON.parse(line) as { level: number; time: number; msg: string; pid: unknown; hostname: unknown };
  const details = Object.entries(fields).map(([name, value]) => `${name}=${String(value)}`).join(" ");
  return `${new Date(time).toLocaleTimeString("en-GB")} ${LEVELS[level] ?? ""}${msg}${details ? `  (${details})` : ""}\n`;
}

const streams: pino.StreamEntry[] = [{ level: environment.terminalLogs as pino.Level, stream: { write: (line: string) => void process.stdout.write(forTerminal(line)) } }];
if (environment.lokiUrl) {
  // Sent by a thread of its own. While Loki is away, the oldest are dropped once 5,000 wait, and nothing else is affected.
  streams.push({ level: "debug", stream: pino.transport({ target: "pino-loki", options: { host: environment.lokiUrl, labels: { app: "jobpilot", part: environment.part }, batching: { interval: 2, maxBufferSize: 5_000 }, timeout: 10_000, silenceErrors: true } }) as pino.DestinationStream });
}
const output = pino({ level: "debug", base: undefined }, pino.multistream(streams));

const write = (level: "debug" | "info" | "warn" | "error") => (sentence: string, fields: Fields = {}, error?: unknown) =>
  output[level]({ ...allowedFields({ ...currentContext(), ...fields }), ...(error === undefined ? {} : allowedFields(describeError(error))) }, sentence);

/**
 * Logs a fixed sentence with named fields. The tracing number is added by itself. Never build the sentence from data:
 * it is not checked. `debug` goes only to Loki, the rest also to the terminal.
 */
export const log = { debug: write("debug"), info: write("info"), warn: write("warn"), error: write("error") };
