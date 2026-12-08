import { DatabaseZap } from "lucide-react";

export function MigrationNotice({ file }: { file: string }) {
  return (
    <div className="flex flex-col items-center rounded-2xl border border-dashed border-amber-300 bg-amber-50/50 px-6 py-12 text-center">
      <span className="flex size-12 items-center justify-center rounded-2xl bg-amber-100 text-amber-700">
        <DatabaseZap className="size-6" />
      </span>
      <p className="mt-4 text-lg font-semibold text-ink">One database step left</p>
      <p className="mt-1.5 max-w-lg text-sm text-ink-muted">
        This page needs the migration <code className="rounded bg-canvas px-1.5 py-0.5 text-[13px]">supabase/migrations/{file}</code>. Open your Supabase
        project → SQL Editor, paste the whole file, and click Run. Then refresh this page.
      </p>
    </div>
  );
}
