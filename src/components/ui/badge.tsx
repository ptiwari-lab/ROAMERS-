import type { ReactNode } from "react";
import { cn } from "@/lib/format";

type Tone = "neutral" | "brand" | "amber" | "demo" | "coral" | "ocean" | "sun";

const tones: Record<Tone, string> = {
  neutral: "bg-ink/5 text-ink-soft ring-ink/10",
  brand: "bg-brand-50 text-brand-700 ring-brand-200",
  amber: "bg-amber-50 text-amber-800 ring-amber-200",
  demo: "bg-violet-50 text-violet-700 ring-violet-200",
  coral: "bg-coral-50 text-coral-700 ring-coral-200",
  ocean: "bg-ocean-50 text-ocean-700 ring-ocean-200",
  sun: "bg-sun-50 text-sun-800 ring-sun-200",
};

export function Badge({ tone = "neutral", children, className }: { tone?: Tone; children: ReactNode; className?: string }) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-semibold ring-1 ring-inset",
        tones[tone],
        className,
      )}
    >
      {children}
    </span>
  );
}

export function DemoBadge({ className }: { className?: string }) {
  return (
    <Badge tone="demo" className={className}>
      <span className="size-1.5 rounded-full bg-violet-500" aria-hidden />
      Demo
    </Badge>
  );
}
