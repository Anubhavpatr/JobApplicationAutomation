import { CircleAlert } from "lucide-react";
import { useId, type ReactNode } from "react";

export const CONTROL = "w-full min-h-10 rounded-md border border-control bg-surface px-2.5 aria-invalid:border-bad aria-invalid:outline aria-invalid:outline-bad focus-visible:outline-2 focus-visible:outline-accent";

interface ControlProps { id: string; "aria-describedby"?: string; "aria-invalid"?: true }
interface Props { label: string; hint?: string; error?: string; children(control: ControlProps): ReactNode }

/** Ties a label, hint and error to a control, so screen readers announce each of them correctly. */
export function Field({ label, hint, error, children }: Props) {
  const id = useId();
  const describedBy = [error && `${id}-error`, hint && `${id}-hint`].filter(Boolean).join(" ") || undefined;
  return (
    <div className="grid min-w-0 content-start gap-1">
      <label htmlFor={id} className="text-sm font-semibold">{label}</label>
      {children({ id, "aria-describedby": describedBy, "aria-invalid": error ? true : undefined })}
      {error && <p id={`${id}-error`} className="flex items-start gap-1.5 text-sm text-bad"><CircleAlert aria-hidden className="mt-0.5 size-4 shrink-0" />{error}</p>}
      {hint && <p id={`${id}-hint`} className="text-[13px] text-muted">{hint}</p>}
    </div>
  );
}
