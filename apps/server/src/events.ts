import type { ServerEvent } from "@jobpilot/shared";

type Listener = (e: ServerEvent) => void;
const listeners = new Set<Listener>();
export const subscribe = (l: Listener) => { listeners.add(l); return () => void listeners.delete(l); };
export const emit = (e: ServerEvent) => listeners.forEach((l) => l(e));
export function log(level: "info" | "error", message: string) {
  console[level](`[${new Date().toLocaleTimeString()}] ${message}`);
  emit({ type: "log", level, message });
}
