import { LoaderCircle, RotateCw } from "lucide-react";
import { Button } from "./Button.tsx";
import { Notice } from "./Notice.tsx";

export function Loading({ error, onRetry }: { error: Error | null; onRetry(): void }) {
  if (!error) return <p role="status" className="flex items-center gap-2 text-muted"><LoaderCircle aria-hidden className="size-4 animate-spin motion-reduce:animate-none" />Loading…</p>;
  return <div className="grid justify-items-start gap-3"><Notice kind="bad">{error.message}</Notice><Button icon={RotateCw} onClick={onRetry}>Try again</Button></div>;
}
