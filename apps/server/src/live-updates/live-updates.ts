import type { LiveEvent } from "@jobpilot/contracts";

type Listener = (event: LiveEvent) => void;
const listeners = new Set<Listener>();

export function publish(event: LiveEvent) {
  for (const listener of listeners) listener(event);
}

export function subscribe(listener: Listener): () => void {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}
