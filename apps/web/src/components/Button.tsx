import { LoaderCircle, type LucideIcon } from "lucide-react";
import type { ButtonHTMLAttributes } from "react";

interface Props extends ButtonHTMLAttributes<HTMLButtonElement> { icon: LucideIcon; primary?: boolean; busy?: boolean }

export function Button({ icon, primary, busy, disabled, children, type = "button", ...rest }: Props) {
  const Icon = busy ? LoaderCircle : icon;
  const colours = primary ? "border-accent bg-accent text-on-accent enabled:hover:brightness-110" : "border-control bg-surface enabled:hover:border-ink";
  return (
    <button {...rest} type={type} disabled={disabled || busy}
      className={`inline-flex min-h-10 items-center justify-center gap-2 rounded-md border px-3.5 font-semibold disabled:opacity-55 ${colours}`}>
      <Icon aria-hidden className={`size-4 shrink-0 ${busy ? "animate-spin motion-reduce:animate-none" : ""}`} />{children}
    </button>
  );
}
