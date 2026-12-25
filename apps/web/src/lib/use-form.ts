import { useEffect, useMemo, useState } from "react";
import type { z } from "zod";
import { getDraft, hasDrafts, setDraft, useDraft } from "./drafts.ts";

/** Finds the message for one field, such as "facts.email" or "resume.experience.0.title". */
export type ErrorOf = (path: string) => string | undefined;

/**
 * A form checked by a Zod schema. Unsaved edits are kept apart from the backend's data, so live updates and
 * moving between pages never discard them. Messages appear after the first attempt to save.
 */
export function useForm<T>(name: string, saved: T, schema: z.ZodType<T>) {
  const draft = useDraft<T>(name);
  const [attempted, setAttempted] = useState(false);
  const value = draft ?? saved;

  const errors = useMemo(() => {
    const result = attempted ? schema.safeParse(value) : undefined;
    return new Map((result?.error?.issues ?? []).toReversed().map((issue) => [issue.path.join("."), issue.message]));
  }, [attempted, schema, value]);

  return {
    value,
    edited: draft !== undefined,
    invalid: errors.size > 0,
    errorOf: ((path) => errors.get(path)) as ErrorOf,
    change: (next: T) => setDraft(name, next),
    /** Runs the save only if everything is valid. Otherwise shows the messages and moves to the first one. */
    submit: async (save: (value: T) => Promise<unknown>) => {
      const result = schema.safeParse(value);
      setAttempted(true);
      if (!result.success) {
        // Small forms inside the page, such as the API key, report their own errors.
        requestAnimationFrame(() => document.querySelector<HTMLElement>("main [aria-invalid=true]:not(form *)")?.focus());
        return false;
      }
      await save(result.data);
      // Keep anything typed while the save was running.
      if (getDraft<T>(name) === draft) setDraft(name, undefined);
      setAttempted(false);
      return true;
    },
  };
}

/** Warns before the browser tab closes while any form has unsaved edits. */
export function useUnsavedWarning() {
  useEffect(() => {
    const warn = (event: BeforeUnloadEvent) => { if (hasDrafts()) event.preventDefault(); };
    addEventListener("beforeunload", warn);
    return () => removeEventListener("beforeunload", warn);
  }, []);
}
