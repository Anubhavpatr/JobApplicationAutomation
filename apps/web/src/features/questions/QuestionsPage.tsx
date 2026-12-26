import type { Question } from "@jobpilot/contracts";
import { Button, Notice } from "@jobpilot/ui";
import { Pencil, Sparkles, Trash2 } from "lucide-react";
import { useState } from "react";
import { IconButton } from "../../components/IconButton.tsx";
import { Loading } from "../../components/Loading.tsx";
import { useHelpWithAll } from "../answer-help/answer-help.queries.ts";
import { AnswerForm } from "./AnswerForm.tsx";
import { useDeleteAnswer, useQuestions } from "./questions.queries.ts";

export function QuestionsPage() {
  const { data, error, refetch } = useQuestions();
  return (
    <div className="grid gap-6">
      <div className="grid gap-1">
        <h1 className="text-2xl font-semibold">Questions</h1>
        <p className="text-muted">Each question is asked once. Your answer is remembered and used for later applications.</p>
      </div>
      {!data ? <Loading error={error} onRetry={refetch} /> : (
        <>
          <section aria-labelledby="open-questions" className="grid gap-3">
            <div role="status"><h2 id="open-questions" className="text-[17px] font-semibold">{data.open.length ? `${data.open.length} to answer` : "Nothing to answer right now"}</h2></div>
            <HelpWithAll open={data.open.filter(({ helpAllowed }) => helpAllowed).length} />
            {data.open.map((question) => (
              <div key={question.id} className="rounded-lg border border-line bg-surface p-5">
                <AnswerForm question={question} label="Save answer">
                  <p className="text-sm text-muted">{question.waiting === 1 ? "1 application is" : `${question.waiting} applications are`} waiting. Applies to: {question.appliesTo}</p>
                </AnswerForm>
              </div>
            ))}
          </section>
          {data.saved.length > 0 && (
            <section aria-labelledby="saved-answers" className="grid gap-3">
              <div>
                <h2 id="saved-answers" className="text-[17px] font-semibold">Saved answers</h2>
                <p className="text-sm text-muted">Changes apply to applications prepared from then on.</p>
              </div>
              <ul className="rounded-lg border border-line bg-surface">{data.saved.map((question) => <SavedAnswer key={question.id} question={question} />)}</ul>
            </section>
          )}
        </>
      )}
    </div>
  );
}

/** Suggestions appear at each question as they arrive. Questions reserved for the user are left out. */
function HelpWithAll({ open }: { open: number }) {
  const help = useHelpWithAll();
  if (open < 2) return null;
  const started = help.data?.questions;
  return (
    <div className="flex flex-wrap items-center gap-3">
      <Button icon={Sparkles} busy={help.isPending} onClick={() => help.mutate()}>Suggest answers for all</Button>
      {started !== undefined && <Notice kind="info">{started ? `Writing ${started === 1 ? "1 suggestion" : `${started} suggestions`}. Each appears at its question.` : "Every question that the AI may help with already has a suggestion."}</Notice>}
      {help.error && <Notice kind="bad">{help.error.message}</Notice>}
    </div>
  );
}

function SavedAnswer({ question }: { question: Question }) {
  const [editing, setEditing] = useState(false);
  const remove = useDeleteAnswer(question.id);
  return (
    <li className="border-t border-line px-5 py-4 first:border-t-0">
      {editing ? <AnswerForm question={question} label="Save change" onDone={() => setEditing(false)} /> : (
        <div className="flex items-start gap-3">
          <div className="grid min-w-0 flex-1 gap-0.5">
            <p className="font-semibold break-words">{question.text}</p>
            <p className="break-words whitespace-pre-line">{question.answer?.join(", ")}</p>
            <p className="text-sm text-muted">Applies to: {question.appliesTo}</p>
            {remove.error && <Notice kind="bad">{remove.error.message}</Notice>}
          </div>
          <IconButton icon={Pencil} label={`Edit the answer to ${question.text}`} onClick={() => setEditing(true)} />
          <IconButton icon={Trash2} label={`Delete the answer to ${question.text}`} disabled={remove.isPending} onClick={() => { if (confirm("Delete this answer? You will be asked again when a form needs it.")) remove.mutate(); }} />
        </div>
      )}
    </li>
  );
}
