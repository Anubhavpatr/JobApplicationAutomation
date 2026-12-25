import { fillPrepared } from "@jobpilot/form-engine";
import { Button, Notice } from "@jobpilot/ui";
import { useMutation, useQuery } from "@tanstack/react-query";
import { BriefcaseBusiness, CircleCheck, PencilLine, X } from "lucide-react";
import { useEffect, useState } from "react";
import { ask } from "../lib/messages.ts";
import { watchSubmission } from "./watch-submission.ts";

const LOOK_EVERY_MS = 1_000;

/** Some boards show another job without loading a new page, and nothing announces it to extensions. */
function useAddress() {
  const [address, setAddress] = useState(location.href);
  useEffect(() => {
    const timer = setInterval(() => setAddress(location.href), LOOK_EVERY_MS);
    return () => clearInterval(timer);
  }, []);
  return address;
}

export function Panel() {
  const address = useAddress();
  const match = useQuery({ queryKey: ["match", address], queryFn: () => ask("match"), staleTime: 0 });
  const [hidden, setHidden] = useState(false);
  const [result, setResult] = useState<{ error?: string }>();
  useEffect(() => watchSubmission((error) => setResult({ error })), []);
  const application = match.data?.application;

  if (hidden) return null;
  if (result) {
    return (
      <Frame onClose={() => setHidden(true)}>
        {result.error ? <Notice kind="bad">{`${result.error}\nMark this application as submitted in JobPilot yourself.`}</Notice> : <Notice kind="good">The site confirmed it. JobPilot marked it as submitted.</Notice>}
      </Frame>
    );
  }
  if (application?.state !== "needs_you") return null;
  return (
    <Frame onClose={() => setHidden(true)}>
      <p className="break-words">{application.title}, {application.company}</p>
      <Fill key={application.id} onSubmitted={() => setResult({})} />
    </Frame>
  );
}

function Frame({ onClose, children }: { onClose(): void; children: React.ReactNode }) {
  return (
    <section aria-label="JobPilot" className="fixed top-4 right-4 z-[2147483647] grid max-h-[80vh] w-80 max-w-[calc(100vw-32px)] gap-3 overflow-y-auto rounded-md border border-line bg-surface p-4 text-left font-sans text-[15px] leading-normal text-ink [box-shadow:0_6px_24px_rgb(0_0_0/.25)]">
      <div className="flex items-center justify-between gap-3">
        <h2 className="flex items-center gap-2 font-semibold"><BriefcaseBusiness aria-hidden className="size-4.5 text-accent" />JobPilot</h2>
        <button type="button" onClick={onClose} aria-label="Close JobPilot" className="grid size-8 place-items-center rounded-md hover:bg-page"><X aria-hidden className="size-4" /></button>
      </div>
      {children}
    </section>
  );
}

function Fill({ onSubmitted }: { onSubmitted(): void }) {
  const fill = useMutation({ mutationFn: async () => (await fillPrepared(await ask("form"))).unfinished });
  const submitted = useMutation({ mutationFn: () => ask("submitted"), onSuccess: onSubmitted });
  const problem = fill.error && (/No application form/.test(fill.error.message) ? "There is no application form on this page. Open the form first." : fill.error.message);
  return (
    <>
      <Button primary={!fill.data} icon={PencilLine} busy={fill.isPending} onClick={() => fill.mutate()}>{fill.data ? "Fill it in again" : "Fill in the form"}</Button>
      {problem && <Notice kind="bad">{problem}</Notice>}
      {fill.data && (fill.data.length ? (
        <div role="status" className="grid gap-1.5 rounded-md bg-warn px-3 py-2 text-on-warn">
          <p className="font-semibold">Please finish these:</p>
          <ul className="grid list-disc gap-1 pl-5">{fill.data.map((text) => <li key={text} className="break-words">{text}</li>)}</ul>
        </div>
      ) : <Notice kind="good">Everything is filled in as you approved it.</Notice>)}
      <p className="text-sm text-muted">Check the form, then press the site's Submit button yourself.</p>
      <Button icon={CircleCheck} busy={submitted.isPending} onClick={() => submitted.mutate()}>I have submitted it</Button>
      {submitted.error && <Notice kind="bad">{submitted.error.message}</Notice>}
    </>
  );
}
