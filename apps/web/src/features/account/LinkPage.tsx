import { Button, Notice } from "@jobpilot/ui";
import { ArrowRight, MailCheck } from "lucide-react";
import { useConfirmEmail, useSetPassword } from "./account.queries.ts";
import { NewPasswordForm } from "./SetPasswordPage.tsx";

export interface Link { kind: "password" | "email"; token: string }

/** The address of a page opened from an email ends with the kind of link and its token. */
export function readLink(): Link | null {
  const [, kind, token] = location.hash.match(/^#\/(password|email)\/([\w-]{20,})$/) ?? [];
  return kind ? { kind: kind as Link["kind"], token } : null;
}

/** `onDone` also takes the token out of the address. */
export function LinkPage({ link: { kind, token }, onDone }: { link: Link; onDone(): void }) {
  return kind === "password" ? <SetByLink token={token} onDone={onDone} /> : <ConfirmEmail token={token} onDone={onDone} />;
}

function SetByLink({ token, onDone }: { token: string; onDone(): void }) {
  const set = useSetPassword();
  if (set.isSuccess) return <Done text="Your password is saved. Sign in with it now." onDone={onDone} />;
  return (
    <div className="grid gap-4">
      <h1 className="text-2xl font-semibold">Choose your password</h1>
      <NewPasswordForm busy={set.isPending} error={set.error} onPassword={(password) => set.mutate({ token, password })} />
    </div>
  );
}

/** Asks for a click, because some mail programs open links by themselves. */
function ConfirmEmail({ token, onDone }: { token: string; onDone(): void }) {
  const confirm = useConfirmEmail();
  if (confirm.isSuccess) return <Done text="Your new email address is saved. You sign in with it from now on." onDone={onDone} />;
  return (
    <div className="grid justify-items-start gap-4">
      <h1 className="text-2xl font-semibold">Confirm your email address</h1>
      <Button primary icon={MailCheck} busy={confirm.isPending} onClick={() => confirm.mutate(token)}>Use this address</Button>
      {confirm.error && <Notice kind="bad">{confirm.error.message}</Notice>}
    </div>
  );
}

const Done = ({ text, onDone }: { text: string; onDone(): void }) => <div className="grid justify-items-start gap-4"><Notice kind="good">{text}</Notice><Button primary icon={ArrowRight} onClick={onDone}>Continue</Button></div>;
