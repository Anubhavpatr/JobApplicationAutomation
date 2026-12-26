import { StepSchema, type StartedStep, type Step } from "@jobpilot/contracts";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useEffect, useEffectEvent, useState } from "react";
import { api } from "./api.ts";

export interface FollowedStep<Input> {
  start(input: Input): void;
  /** Forgets the last result, for example when another file is chosen. */
  reset(): void;
  working: boolean;
  done: boolean;
  step: Step | undefined;
  error: Error | null;
}

/** Starts slow work and follows it until its result is there. `onDone` gets the result once. */
export function useStep<Input>(request: (input: Input) => Promise<StartedStep>, onDone?: (result: unknown) => void): FollowedStep<Input> {
  const [id, setId] = useState<number | null>(null);
  const begin = useMutation({ mutationFn: request, onSuccess: ({ step }) => setId(step) });
  // The live connection says when it changes.
  const { data: step, error } = useQuery({ queryKey: ["steps", id], enabled: id !== null, queryFn: () => api(`/steps/${id}`, StepSchema) });
  const status = step?.status;
  const finish = useEffectEvent(() => onDone?.(step?.result));
  useEffect(() => { if (status === "done") finish(); }, [id, status]);
  const reset = () => { setId(null); begin.reset(); };
  return {
    start: (input) => { reset(); begin.mutate(input); }, reset, step, done: status === "done",
    working: begin.isPending || (id !== null && !error && status !== "done" && status !== "failed"), error: begin.error ?? error,
  };
}
