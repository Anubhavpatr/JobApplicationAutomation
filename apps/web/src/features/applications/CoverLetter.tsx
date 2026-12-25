import { takesLetter, type ApplicationDetail } from "@jobpilot/contracts";
import { MailX, Pencil, Save, Send } from "lucide-react";
import { useState } from "react";
import { Button } from "../../components/Button.tsx";
import { Notice } from "../../components/Notice.tsx";
import { Panel } from "../../components/Panel.tsx";
import { TextField } from "../../components/TextField.tsx";
import { getDraft, setDraft, useDraft } from "../../lib/drafts.ts";
import { useEditLetter } from "./applications.queries.ts";

export function CoverLetter({ application: { id, state, coverLetter, sendLetter, letterProblems, fields, updatedAt } }: { application: ApplicationDetail }) {
  const name = `application-${id}-letter`;
  const [editing, setEditing] = useState(() => getDraft(name) !== undefined);
  const text = useDraft<string>(name) ?? coverLetter;
  const edit = useEditLetter(id);
  const close = () => { setDraft(name, undefined); setEditing(false); };
  const letterFields = fields.filter(takesLetter);
  const accepted = letterFields.length > 0;
  const required = letterFields.some((field) => field.required);
  const canEdit = state === "ready";
  const use = !accepted ? "This form has no place for a cover letter, so it is not sent." : !sendLetter ? "You chose not to send this letter." : "Written by AI, so please check it. It is sent with this application.";
  return (
    <Panel title="Cover letter" description={use}>
      {letterProblems.length > 0 && accepted && sendLetter && (
        <div className="grid gap-1.5 rounded-md bg-warn px-4 py-3 text-on-warn">
          <p className="font-semibold">Correct this before approving:</p>
          <ul className="grid list-disc gap-1 pl-5">{letterProblems.map((problem) => <li key={problem} className="break-words">{problem}</li>)}</ul>
        </div>
      )}
      {editing && canEdit ? (
        <form className="grid gap-3" onSubmit={(event) => { event.preventDefault(); edit.mutate({ text, send: true, updatedAt }, { onSuccess: close }); }}>
          <TextField label="Letter" multiline value={text} onChange={(next) => setDraft(name, next)} hint="A new PDF is made, and the application comes back to review." />
          <div className="flex flex-wrap items-center gap-3">
            <Button type="submit" primary icon={Save} busy={edit.isPending} disabled={!text.trim() || text === coverLetter}>Save letter</Button>
            <button type="button" onClick={close} className="min-h-10 px-2 text-accent hover:underline">Cancel</button>
          </div>
        </form>
      ) : <p className="break-words whitespace-pre-line">{coverLetter}</p>}
      {canEdit && !editing && accepted && (
        <div className="flex flex-wrap gap-3">
          <Button icon={Pencil} onClick={() => setEditing(true)}>Edit letter</Button>
          {!required && <Button icon={sendLetter ? MailX : Send} busy={edit.isPending} onClick={() => edit.mutate({ text: coverLetter, send: !sendLetter, updatedAt })}>{sendLetter ? "Do not send it" : "Send it after all"}</Button>}
        </div>
      )}
      {edit.error && <Notice kind="bad">{edit.error.message}</Notice>}
    </Panel>
  );
}
