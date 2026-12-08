import { DatabaseZap } from "lucide-react";
import { Card } from "@/components/ui/card";

/** Shown when the route data doesn't match the route-planner schema (migration not applied). */
export function MigrationNeeded({ problems }: { problems: string[] }) {
  return (
    <Card className="p-6 sm:p-8">
      <span className="flex size-12 items-center justify-center rounded-2xl bg-amber-50 text-amber-700">
        <DatabaseZap className="size-6" />
      </span>
      <h2 className="mt-4 text-xl font-bold tracking-tight text-ink">The route planner needs a database update</h2>
      <p className="mt-2 max-w-xl text-ink-soft">
        In Supabase, open <span className="font-semibold">SQL Editor</span> and run{" "}
        <code className="rounded bg-canvas px-1.5 py-0.5 text-[13px]">supabase/migrations/20261207000004_route_planner.sql</code>.
        It upgrades existing trips automatically and is safe to run more than once. Then refresh this page.
      </p>
      {problems.length > 0 && (
        <details className="mt-4 text-sm text-ink-muted">
          <summary className="cursor-pointer font-medium">Technical details</summary>
          <ul className="mt-2 list-disc pl-5">
            {problems.map((p) => (
              <li key={p}>{p}</li>
            ))}
          </ul>
        </details>
      )}
    </Card>
  );
}
