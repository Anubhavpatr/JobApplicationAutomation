import type { AiReuse, Settings } from "@jobpilot/contracts";
import { Eraser } from "lucide-react";
import { Button } from "../../components/Button.tsx";
import { Notice } from "../../components/Notice.tsx";
import { Panel } from "../../components/Panel.tsx";
import { useAiReuse, useClearAiAnswers } from "./settings.queries.ts";

export function ReuseSection({ settings, onChange }: { settings: Settings; onChange(part: Partial<Settings>): void }) {
  const reuse = useAiReuse();
  const clear = useClearAiAnswers();
  return (
    <Panel title="Saving AI use" description="An AI answer is kept for 30 days, so the same request is not paid for twice.">
      <label className="flex items-center gap-2.5">
        <input type="checkbox" checked={settings.reuseAiAnswers} onChange={(e) => onChange({ reuseAiAnswers: e.target.checked })} className="size-4 accent-accent" />
        Reuse earlier AI answers
      </label>
      <div className="flex flex-wrap items-center gap-3 border-t border-line pt-4">
        <Button icon={Eraser} busy={clear.isPending} onClick={() => clear.mutate()}>Clear stored answers</Button>
        {clear.error ? <Notice kind="bad">{clear.error.message}</Notice> : reuse.data && <Notice kind="info">{describe(reuse.data)}</Notice>}
      </div>
    </Panel>
  );
}

function describe({ available, reused, sent }: AiReuse) {
  if (!available) return "The answer store is not running, so every request goes to the AI provider.";
  if (!reused && !sent) return "No AI requests yet.";
  return `${reused.toLocaleString()} ${reused === 1 ? "answer" : "answers"} reused, ${sent.toLocaleString()} ${sent === 1 ? "request" : "requests"} sent.`;
}
