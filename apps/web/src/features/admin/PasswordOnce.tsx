import type { TemporaryPassword } from "@jobpilot/contracts";

/** A temporary password. The backend keeps only its hash, so it cannot be shown again. */
export function PasswordOnce({ result: { account, password } }: { result: TemporaryPassword }) {
  return (
    <div role="status" className="grid gap-1.5 rounded-md bg-warn px-4 py-3 text-on-warn">
      <p>Temporary password for {account.name}, shown only now:</p>
      <p className="font-mono text-lg font-semibold break-all select-all">{password}</p>
      <p className="text-sm">It works for 24 hours, and has to be replaced at the first sign-in. They sign in as {account.email ?? account.username}.</p>
    </div>
  );
}
