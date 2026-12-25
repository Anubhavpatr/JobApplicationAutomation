import type { LucideIcon } from "lucide-react";
import type { ButtonHTMLAttributes } from "react";

interface Props extends ButtonHTMLAttributes<HTMLButtonElement> { icon: LucideIcon; label: string }

/** A small button without visible text. The label is read aloud and shown on hover. */
export function IconButton({ icon: Icon, label, ...rest }: Props) {
  return (
    <button {...rest} type="button" aria-label={label} title={label} className="grid size-8 shrink-0 place-items-center rounded-md text-muted enabled:hover:bg-page enabled:hover:text-ink disabled:opacity-35">
      <Icon aria-hidden className="size-4" />
    </button>
  );
}
