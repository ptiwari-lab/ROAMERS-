import type { LucideIcon } from "lucide-react";
import { cn } from "@/lib/format";
import { Card } from "./card";

const TONES = {
  brand: "bg-brand-50 text-brand-700",
  coral: "bg-coral-50 text-coral-600",
  ocean: "bg-ocean-50 text-ocean-600",
  sun: "bg-sun-50 text-sun-800",
  neutral: "bg-canvas text-ink-soft",
} as const;
export type StatTone = keyof typeof TONES;

export function StatCard({
  label,
  value,
  hint,
  icon: Icon,
  tone = "brand",
  className,
}: {
  label: string;
  value: string;
  hint?: React.ReactNode;
  icon: LucideIcon;
  tone?: StatTone;
  className?: string;
}) {
  return (
    <Card className={cn("p-5", className)}>
      <div className="flex items-center justify-between gap-3">
        <p className="text-sm font-semibold text-ink-muted">{label}</p>
        <span className={cn("flex size-10 shrink-0 items-center justify-center rounded-2xl", TONES[tone])}>
          <Icon className="size-5" strokeWidth={2} />
        </span>
      </div>
      <p className="mt-3 break-words text-2xl font-extrabold tracking-tight text-ink tabular-nums sm:text-[28px]">{value}</p>
      {hint && <p className="mt-1 text-xs text-ink-muted">{hint}</p>}
    </Card>
  );
}
