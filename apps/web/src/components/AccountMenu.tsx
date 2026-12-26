import { LogOut } from "lucide-react";
import { useSignOut } from "../features/account/account.queries.ts";
import { hasDrafts } from "../lib/drafts.ts";

/** Who is signed in, and the way out. */
export function AccountMenu({ name }: { name: string }) {
  const signOut = useSignOut();
  const leave = () => { if (!hasDrafts() || confirm("You have unsaved changes. Sign out and lose them?")) signOut.mutate(false); };
  return (
    <div className="ml-auto flex items-center gap-3">
      <span className="max-w-48 truncate text-muted">{name}</span>
      <button type="button" disabled={signOut.isPending} onClick={leave} className="flex min-h-8 items-center gap-1.5 rounded-md px-2 text-accent hover:underline"><LogOut aria-hidden className="size-4" />Sign out</button>
    </div>
  );
}
