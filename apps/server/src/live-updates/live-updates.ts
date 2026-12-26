import { EVENT_NAMES, type LiveEvent } from "@jobpilot/contracts";
import { listen, notify } from "../database/postgres/listen.ts";
import { currentContext, traced } from "../tracing/context.ts";
import { log } from "../tracing/logger.ts";

/** `user` is null if the change concerns everyone. */
type Listener = (event: LiveEvent, user: number | null) => void;
type Message = { event: LiveEvent; user: number | null; trace?: string } | { ended: number[] } | { work: true };

const listeners = new Set<Listener>();
const endListeners = new Set<(sessions: number[]) => void>();
const workListeners = new Set<() => void>();
let stopListening: Promise<() => Promise<void>> | undefined;

/** Announces a change to one user, or to everyone. It travels through Postgres, so it also reaches the other programs. */
export function publish(event: LiveEvent, user: number | null) {
  // Losing an announcement only means that a page shows the change later.
  void notify({ event, user, trace: currentContext().trace } satisfies Message).catch((error: Error) => log.warn("A live update could not be sent", {}, error));
}

export const announceSessionEnd = async (sessions: number[]) => { if (sessions.length) await notify({ ended: sessions } satisfies Message); };

/** Tells the publisher, wherever it runs, that a step may be due. It also looks by itself, so losing this only costs a moment. */
export function announceWork() {
  void notify({ work: true } satisfies Message).catch((error: Error) => log.warn("New work could not be announced", {}, error));
}
export function onWork(listener: () => void): () => void {
  workListeners.add(listener);
  return () => void workListeners.delete(listener);
}

export function subscribe(listener: Listener): () => void {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

export function onSessionEnd(listener: (sessions: number[]) => void): () => void {
  endListeners.add(listener);
  return () => void endListeners.delete(listener);
}

/** Has to run before anything subscribes. Calling it again does nothing. */
export async function startLiveUpdates() {
  stopListening ??= listen(
    (received) => {
      const message = received as Message;
      if ("ended" in message) for (const listener of endListeners) listener(message.ended);
      else if ("work" in message) for (const listener of workListeners) listener();
      else traced({ trace: message.trace }, () => { for (const listener of listeners) listener(message.event, message.user); }); // so that work it starts belongs to the change
    },
    () => { for (const what of EVENT_NAMES) for (const listener of listeners) listener({ type: "changed", what }, null); },
  );
  await stopListening;
}

export async function stopLiveUpdates() {
  const stop = await stopListening;
  stopListening = undefined;
  await stop?.();
}
