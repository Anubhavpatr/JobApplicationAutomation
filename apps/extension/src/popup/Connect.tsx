import { ConnectedSchema, ConnectSchema } from "@jobpilot/contracts";
import { Button, Notice } from "@jobpilot/ui";
import { useMutation } from "@tanstack/react-query";
import { Link2 } from "lucide-react";
import { useState } from "react";
import { api } from "../lib/backend.ts";
import { saveConnection, type Connection } from "../lib/connection.ts";

/** Ties the extension to an account with a code from the dashboard, so it never sees the password. */
export function Connect({ onConnected }: { onConnected(connection: Connection): void }) {
  const [code, setCode] = useState("");
  const connect = useMutation({
    mutationFn: async () => {
      const connection = await api("/extension/connect", ConnectedSchema, { method: "POST", body: ConnectSchema.parse({ code }) });
      await saveConnection(connection);
      return connection;
    },
    onSuccess: onConnected,
  });
  return (
    <form className="grid gap-3" onSubmit={(event) => { event.preventDefault(); connect.mutate(); }}>
      <p>In the dashboard, open Settings, then "Browser extension", and get a code.</p>
      <label className="grid gap-1 font-semibold">Code
        <input value={code} onChange={(event) => setCode(event.target.value)} autoFocus autoComplete="off" spellCheck={false} maxLength={20}
          className="min-h-10 w-full rounded-md border border-control bg-surface px-2.5 font-mono font-normal uppercase" />
      </label>
      <Button type="submit" primary icon={Link2} busy={connect.isPending} disabled={!code.trim()}>Connect</Button>
      {connect.error && <Notice kind="bad">{connect.error.message}</Notice>}
    </form>
  );
}
