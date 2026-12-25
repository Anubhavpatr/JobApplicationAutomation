import type { Profile } from "@jobpilot/contracts";
import { useId, useState } from "react";
import { FileUp } from "lucide-react";
import { Button } from "../../components/Button.tsx";
import { Notice } from "../../components/Notice.tsx";
import { Panel } from "../../components/Panel.tsx";
import { useReadResume } from "./profile.queries.ts";

export function ResumeUpload({ replaces, onRead }: { replaces: boolean; onRead(profile: Profile): void }) {
  const read = useReadResume();
  const [file, setFile] = useState<File | null>(null);
  const id = useId();

  function start() {
    if (!file || (replaces && !confirm("Replace what is on this page with the contents of this resume? Nothing is saved until you press Save profile."))) return;
    read.mutate(file, { onSuccess: ({ profile }) => onRead(profile) });
  }

  return (
    <Panel title="Upload a resume" description={<>
      PDF, DOCX, TXT or MD, up to 10 MB. Its text is sent to the AI provider chosen in <a href="#/settings" className="text-accent underline">Settings</a>,
      which fills in the sections below for you to check. You can also type them in yourself.
    </>}>
      <div className="flex flex-wrap items-center gap-3">
        <label htmlFor={id} className="sr-only">Resume file</label>
        <input id={id} type="file" accept=".pdf,.docx,.txt,.md" disabled={read.isPending} onChange={(e) => { setFile(e.target.files?.[0] ?? null); read.reset(); }}
          className="min-w-0 max-w-full file:mr-3 file:min-h-10 file:rounded-md file:border file:border-solid file:border-control file:bg-surface file:px-3.5 file:font-semibold file:text-ink" />
        <Button icon={FileUp} busy={read.isPending} disabled={!file} onClick={start}>Read resume</Button>
      </div>
      {read.isPending && <Notice kind="info">Reading your resume. This can take a minute.</Notice>}
      {read.isSuccess && <Notice kind="good">Your resume was read. Check every section below, then save.</Notice>}
      {read.error && <Notice kind="bad">{read.error.message}</Notice>}
    </Panel>
  );
}
