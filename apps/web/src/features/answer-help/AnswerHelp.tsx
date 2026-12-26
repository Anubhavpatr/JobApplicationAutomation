import { HELP_CHANGES, type HelpChange, type HelpModel as Model } from "@jobpilot/contracts";
import { Button, Notice } from "@jobpilot/ui";
import { Sparkles } from "lucide-react";
import { useId, useState } from "react";
import { CONTROL } from "../../components/Field.tsx";
import { useAllowance } from "../plans/plans.queries.ts";
import { useAskForHelp, useVersions, type About } from "./answer-help.queries.ts";
import { HelpModel } from "./HelpModel.tsx";
import { HelpVersions } from "./HelpVersions.tsx";

const LABELS: Record<HelpChange, string> = { shorter: "Shorter", longer: "Longer", simpler: "Simpler", "more formal": "More formal", different: "Try again" };

interface Props { about: About; /** What is in the answer field now. */ typed: string[]; onUse(values: string[]): void }

/** Lets the AI suggest an answer. The answer field only changes when the user chooses "Use this" (HELP-4). */
export function AnswerHelp({ about, typed, onUse }: Props) {
  const id = useId();
  const { data } = useVersions(about);
  const ask = useAskForHelp(about);
  const [opened, setOpened] = useState(false);
  const [model, setModel] = useState<Model>("best");
  const [other, setOther] = useState<Model>();
  const [wish, setWish] = useState("");
  const [chosen, setChosen] = useState<number>();
  const { data: allowance } = useAllowance();
  const versions = data?.versions ?? [];
  const from = versions.some((version) => version.id === chosen) ? chosen : versions.find(({ values }) => values.length)?.id;
  const text = typed.join(", ");
  const send = (change?: HelpChange) => {
    setOpened(true);
    const request = { change, wish, from: change || wish ? from : undefined, typed: text };
    ask.mutate([model, ...(other ? [other] : [])].map((one) => ({ ...request, model: one })), { onSuccess: () => { setWish(""); setChosen(undefined); } });
  };
  const use = (values: string[]) => {
    if (!text.trim() || text === values.join(", ") || confirm("Replace what you have written with this version?")) onUse(values);
  };
  if (!opened && !versions.length) return <div><Button icon={Sparkles} onClick={() => setOpened(true)}>Help me answer</Button></div>;
  return (
    <section aria-label="Help me answer" className="grid gap-4 rounded-md bg-page p-4">
      <div className="grid gap-3 sm:grid-cols-2">
        <HelpModel label="Model for this answer" value={model} onChange={(value) => setModel(value ?? "best")} />
        <HelpModel label="Compare with" none="No other model" value={other} onChange={setOther} />
      </div>
      <div className="grid gap-1.5">
        <label htmlFor={id} className="text-sm font-semibold">{versions.length ? "What should change?" : "Anything it should mention? (optional)"}</label>
        <textarea id={id} value={wish} maxLength={1000} aria-describedby={`${id}-help`} onChange={(e) => setWish(e.target.value)} className={`${CONTROL} field-sizing-content min-h-10 resize-y py-2`} />
        <p id={`${id}-help`} className="text-sm text-muted">Facts you give here are taken as true. Nothing is saved until you choose a version and save your answer.{allowance && allowance.from !== "nothing" && ` You have used about ${allowance.usedPercent}% of your ${allowance.from === "trial" ? "free trial" : "allowance"}.`}</p>
      </div>
      <div className="flex flex-wrap gap-2">
        <Button icon={Sparkles} busy={ask.isPending} onClick={() => send()}>{versions.length ? wish ? "Change it" : "Suggest another" : "Suggest an answer"}</Button>
        {from !== undefined && HELP_CHANGES.map((change) => (
          <button key={change} type="button" disabled={ask.isPending} onClick={() => send(change)} className="min-h-10 rounded-md px-3 text-sm font-semibold text-accent hover:underline disabled:opacity-55">{LABELS[change]}</button>
        ))}
      </div>
      <div role="status" className="text-sm text-muted empty:hidden">{ask.isPending ? "Writing. This takes up to a minute." : ""}</div>
      {ask.error && <Notice kind="bad">{ask.error.message}</Notice>}
      {versions.length > 0 && <HelpVersions versions={versions} from={from} onFrom={setChosen} onUse={use} />}
    </section>
  );
}
