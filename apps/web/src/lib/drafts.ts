import { useSyncExternalStore } from "react";

/**
 * Unsaved form edits, kept outside the pages so they survive moving between them. They are not in the
 * TanStack Query cache because it updates the screen with a delay, which loses characters while typing.
 */
const drafts = new Map<string, unknown>();
const listeners = new Set<() => void>();

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

export const getDraft = <T>(name: string) => drafts.get(name) as T | undefined;
export const hasDrafts = () => drafts.size > 0;

export const useHasDrafts = (prefix: string) => useSyncExternalStore(subscribe, () => [...drafts.keys()].some((name) => name.startsWith(prefix)));

export function setDraft(name: string, value: unknown) {
  if (value === undefined) drafts.delete(name);
  else drafts.set(name, value);
  listeners.forEach((listener) => listener());
}

/** On sign-out, so the next person at this browser does not see them. */
export function clearDrafts() {
  drafts.clear();
  listeners.forEach((listener) => listener());
}

export const useDraft = <T>(name: string) => useSyncExternalStore(subscribe, () => getDraft<T>(name));
