import type { Me, Role } from "@jobpilot/contracts";
import { Button } from "@jobpilot/ui";
import { BriefcaseBusiness, LogOut } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import { Loading } from "../../components/Loading.tsx";
import { useMe, useSignOut } from "./account.queries.ts";
import { AuthenticatorSetup } from "./AuthenticatorSetup.tsx";
import { LinkPage, readLink } from "./LinkPage.tsx";
import { SetPasswordPage } from "./SetPasswordPage.tsx";
import { CodeForm, SignInPage } from "./SignInPage.tsx";

/** Shows the page only to a signed-in account of this kind that has nothing left to set up. */
export function AccountGate({ role, children }: { role: Role; children(me: Me): ReactNode }) {
  const { data: me, error, refetch } = useMe();
  const [link, setLink] = useState(readLink);
  useEffect(() => {
    const update = () => setLink(readLink());
    addEventListener("hashchange", update);
    return () => removeEventListener("hashchange", update);
  }, []);
  if (link) return <Narrow><LinkPage key={link.token} link={link} onDone={() => { history.replaceState(null, "", location.pathname); setLink(null); }} /></Narrow>;
  if (me === undefined) return <Narrow><Loading error={error} onRetry={refetch} /></Narrow>;
  if (!me) return <Narrow><SignInPage /></Narrow>;
  if (me.next) {
    return (
      <Narrow>
        {me.next === "code" ? <CodeForm /> : me.next === "password" ? <SetPasswordPage me={me} /> : <AuthenticatorSetup required />}
        <SignOut />
      </Narrow>
    );
  }
  if (me.role !== role) return <Narrow><WrongArea role={me.role} /><SignOut /></Narrow>;
  return <div key={me.id} className="contents">{children(me)}</div>;
}

function Narrow({ children }: { children: ReactNode }) {
  return (
    <main className="mx-auto grid max-w-md gap-6 px-4 pt-16 pb-16">
      <p className="flex items-center gap-2 text-lg font-semibold"><BriefcaseBusiness aria-hidden className="size-6 text-accent" />JobPilot</p>
      {children}
    </main>
  );
}

function WrongArea({ role }: { role: Role }) {
  const [text, address, label] = role === "admin"
    ? ["You are signed in as an admin. Admin accounts have no applications of their own.", "/admin", "Open the admin area"] : ["Only admins can open this page.", "/", "Open your dashboard"];
  return <div className="grid gap-3"><h1 className="text-2xl font-semibold">Wrong account</h1><p>{text}</p><p><a href={address} className="text-accent underline">{label}</a></p></div>;
}

function SignOut() {
  const signOut = useSignOut();
  return <div><Button icon={LogOut} busy={signOut.isPending} onClick={() => signOut.mutate(false)}>Sign out</Button></div>;
}
