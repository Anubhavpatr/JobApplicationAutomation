import { CircleAlert, CircleCheck, Info } from "lucide-react";

const KINDS = {
  good: { Icon: CircleCheck, colour: "text-good" },
  bad: { Icon: CircleAlert, colour: "text-bad" },
  info: { Icon: Info, colour: "text-ink" },
};

export function Notice({ kind, children }: { kind: keyof typeof KINDS; children: string }) {
  const { Icon, colour } = KINDS[kind];
  return (
    <p role={kind === "bad" ? "alert" : "status"} className={`flex items-start gap-2 ${colour}`}>
      <Icon aria-hidden className="mt-0.5 size-4.5 shrink-0" /><span className="min-w-0 break-words whitespace-pre-line">{children}</span>
    </p>
  );
}
