import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";

export function EmptyState({ icon: Icon, title, description, action }: { icon: LucideIcon; title: string; description: string; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center rounded-[var(--radius-card)] border border-dashed border-line-strong bg-surface/70 px-6 py-10 text-center">
      <span className="flex size-12 items-center justify-center rounded-2xl bg-gradient-to-br from-ocean-50 to-brand-50 text-ocean-600">
        <Icon className="size-6" />
      </span>
      <p className="mt-3 font-bold text-ink">{title}</p>
      <p className="mt-1 max-w-sm text-sm text-ink-muted">{description}</p>
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}
