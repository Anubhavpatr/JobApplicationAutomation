import type { AuthenticatorSetup as Setup } from "@jobpilot/contracts";
import { Notice } from "@jobpilot/ui";
import { useQuery } from "@tanstack/react-query";
import { toDataURL } from "qrcode";
import { useEffect } from "react";
import { Loading } from "../../components/Loading.tsx";
import { useFinishAuthenticator, useStartAuthenticator } from "./account.queries.ts";
import { CodeInput } from "./SignInPage.tsx";

/** For an admin's first sign-in. They have just entered their password, so it is not asked for again. */
export function RequiredAuthenticator() {
  const { mutate: start, data: setup, error } = useStartAuthenticator();
  useEffect(() => start(""), [start]);
  return setup ? <AuthenticatorSetup setup={setup} required /> : <Loading error={error} onRetry={() => start("")} />;
}

/** Connects an authenticator app. The picture is made here, so the secret is not sent to anyone else. */
export function AuthenticatorSetup({ setup, required = false }: { setup: Setup; required?: boolean }) {
  const finish = useFinishAuthenticator();
  const picture = useQuery({ queryKey: ["account", "authenticator-picture", setup.address], queryFn: () => toDataURL(setup.address, { margin: 2, width: 220 }), gcTime: 0 });
  return (
    <div className="grid gap-4">
      {required ? <h1 className="text-2xl font-semibold">Set up your authenticator app</h1> : <h3 className="font-semibold">Set up your authenticator app</h3>}
      <p>{required && "Admin accounts need a code as well as a password. "}Scan this picture with an app such as Google Authenticator, then enter the code it shows.</p>
      {picture.data && <img src={picture.data} alt="QR code for your authenticator app. The text below does the same." width={220} height={220} className="rounded-md" />}
      <p className="text-sm">Or type this into the app: <code className="font-mono break-all">{setup.secret}</code></p>
      <CodeInput label="Turn on" busy={finish.isPending} error={finish.error} onCode={finish.mutate} />
      {finish.isSuccess && <Notice kind="good">Turned on. You will be asked for a code when you sign in.</Notice>}
    </div>
  );
}
