import type { ComponentProps, ReactNode } from "react";
import { cn } from "@/lib/format";

export function Field({ label, htmlFor, hint, error, children, className }: {
  label: string; htmlFor: string; hint?: string; error?: string; children: ReactNode; className?: string;
}) {
  return (
    <div className={className}>
      <label htmlFor={htmlFor} className="block text-sm font-semibold text-ink">{label}</label>
      <div className="mt-1.5">{children}</div>
      {error ? (
        <p className="mt-1.5 text-xs font-medium text-rose-600">{error}</p>
      ) : hint ? (
        <p className="mt-1.5 text-xs text-ink-muted">{hint}</p>
      ) : null}
    </div>
  );
}

const control =
  "block w-full rounded-xl border border-line bg-surface px-3.5 py-2.5 text-[15px] text-ink shadow-sm placeholder:text-ink-muted/70 transition focus:border-ocean-500 focus:outline-none focus:ring-4 focus:ring-ocean-100 aria-[invalid=true]:border-rose-400 aria-[invalid=true]:ring-rose-100";

export function Input({ className, ...props }: ComponentProps<"input">) {
  return <input className={cn(control, className)} {...props} />;
}

export function Select({ className, ...props }: ComponentProps<"select">) {
  return <select className={cn(control, "appearance-none bg-[url('data:image/svg+xml;utf8,<svg xmlns=%22http://www.w3.org/2000/svg%22 viewBox=%220 0 20 20%22 fill=%22%236b7280%22><path d=%22M5.5 7.5l4.5 4.5 4.5-4.5%22/></svg>')] bg-[length:20px] bg-[right_0.75rem_center] bg-no-repeat pr-10", className)} {...props} />;
}

export function Textarea({ className, ...props }: ComponentProps<"textarea">) {
  return <textarea className={cn(control, "resize-y", className)} {...props} />;
}
