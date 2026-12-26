import { Button, Notice } from "@jobpilot/ui";
import { Link2, Unlink } from "lucide-react";
import { Panel } from "../../components/Panel.tsx";
import { timeAgo } from "../../lib/dates.ts";
import { useConnections, useCreateCode, useDisconnect } from "./account.queries.ts";

export function ExtensionSection() {
  const connections = useConnections().data?.connections ?? [];
  const create = useCreateCode();
  const disconnect = useDisconnect();
  const error = create.error ?? disconnect.error;
  return (
    <Panel title="Browser extension" description="Connect the JobPilot extension in Chrome to your account.">
      {connections.length > 0 && (
        <ul>
          {connections.map(({ id, connectedAt, usedAt }) => (
            <li key={id} className="flex flex-wrap items-center justify-between gap-3 border-t border-line py-2.5">
              <span>Connected {timeAgo(connectedAt)} <span className="text-sm text-muted">Last used {timeAgo(usedAt)}</span></span>
              <Button icon={Unlink} busy={disconnect.isPending && disconnect.variables === id} onClick={() => disconnect.mutate(id)}>Disconnect</Button>
            </li>
          ))}
        </ul>
      )}
      <div className="flex flex-wrap items-center gap-3">
        <Button icon={Link2} busy={create.isPending} onClick={() => create.mutate()}>Get a code</Button>
        {create.data && <p role="status">Click the JobPilot icon in Chrome and enter <strong className="font-mono text-lg">{create.data.code}</strong> within 10 minutes. It works once.</p>}
      </div>
      {error && <Notice kind="bad">{error.message}</Notice>}
    </Panel>
  );
}
