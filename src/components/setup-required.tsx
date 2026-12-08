import Link from "next/link";
import { AlertTriangle, CheckCircle2, Database, KeyRound, Link2, PlayCircle, ShieldAlert, XCircle } from "lucide-react";
import { DEMO_PATH } from "@/lib/demo-data";
import { setupIssues } from "@/lib/supabase/config";
import { ButtonLink } from "@/components/ui/button";

/** Keep in sync with supabase/migrations (run in this order). */
export const MIGRATIONS = [
  "20261207000001_core_schema.sql",
  "20261207000002_security.sql",
  "20261207000003_itinerary_rpcs.sql",
  "20261207000004_route_planner.sql",
  "20261207000005_expenses.sql",
  "20261207000006_settlements.sql",
  "20261208000007_group_travel.sql",
  "20261208000008_trip_cover.sql",
];

const code = "rounded-md bg-navy-900/5 px-1.5 py-0.5 font-mono text-[12.5px] text-ink";

function Check({ ok, warn, label, detail }: { ok: boolean; warn?: boolean; label: string; detail: React.ReactNode }) {
  const Icon = ok ? CheckCircle2 : warn ? ShieldAlert : XCircle;
  return (
    <li className="flex gap-3 rounded-2xl bg-surface p-3.5 ring-1 ring-line">
      <Icon className={`mt-0.5 size-5 shrink-0 ${ok ? "text-brand-600" : warn ? "text-sun-700" : "text-coral-600"}`} aria-hidden />
      <div className="min-w-0 text-sm">
        <p className="font-bold text-ink">
          {label} <span className="sr-only">{ok ? "(set)" : "(needs attention)"}</span>
        </p>
        <p className="mt-0.5 text-ink-muted">{detail}</p>
      </div>
    </li>
  );
}

/**
 * Shown wherever accounts are needed but Supabase isn't configured. It says exactly
 * which setting is missing (never its value) and keeps the sample-data demo separate.
 */
export function SetupRequired({ compact = false }: { compact?: boolean }) {
  const has = (i: string) => setupIssues.includes(i as (typeof setupIssues)[number]);
  const urlOk = !has("missing-url") && !has("invalid-url");
  const keyOk = !has("missing-key") && !has("secret-key");

  if (compact) {
    return (
      <div>
        <span className="flex size-12 items-center justify-center rounded-2xl bg-sun-100 text-sun-800">
          <Database className="size-6" />
        </span>
        <h1 className="mt-5 text-[28px] font-extrabold tracking-tight text-ink">Accounts aren&apos;t switched on yet</h1>
        <p className="mt-2 text-ink-soft">
          ROAMERS stores accounts and trips in Supabase, and this copy of the app hasn&apos;t been connected to a Supabase project yet.
        </p>
        <div className="mt-6 flex flex-wrap gap-2">
          <ButtonLink href="/setup">See what&apos;s missing</ButtonLink>
          <ButtonLink href={DEMO_PATH} variant="secondary">
            <PlayCircle className="size-4" /> Preview the demo
          </ButtonLink>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div className="rounded-[1.75rem] bg-gradient-to-br from-sun-50 via-surface to-ocean-50 p-6 ring-1 ring-line sm:p-8">
        <span className="inline-flex items-center gap-1.5 rounded-full bg-sun-100 px-3 py-1 text-xs font-bold text-sun-800">
          <AlertTriangle className="size-3.5" /> Setup needed
        </span>
        <h1 className="mt-4 text-3xl font-extrabold tracking-tight text-ink sm:text-4xl">Connect ROAMERS to your database</h1>
        <p className="mt-3 max-w-2xl text-ink-soft">
          Your dashboard, trips and accounts live in Supabase. This copy of the app can&apos;t find a usable Supabase configuration, so
          sign-in and the dashboard are switched off rather than showing anything that isn&apos;t real.
        </p>
        <ul className="mt-6 grid gap-3 sm:grid-cols-2">
          <Check
            ok={urlOk}
            label="Project URL"
            detail={
              has("invalid-url") ? (
                <>
                  <code className={code}>NEXT_PUBLIC_SUPABASE_URL</code> is set but isn&apos;t a valid URL.
                </>
              ) : urlOk ? (
                <>
                  <code className={code}>NEXT_PUBLIC_SUPABASE_URL</code> is set.
                </>
              ) : (
                <>
                  <code className={code}>NEXT_PUBLIC_SUPABASE_URL</code> is missing.
                </>
              )
            }
          />
          <Check
            ok={keyOk}
            warn={has("secret-key")}
            label="Public (publishable) key"
            detail={
              has("secret-key") ? (
                <>That key is a secret / service-role key. ROAMERS refuses it. Use the publishable (or anon) key instead, and rotate the secret key in Supabase if it was shared.</>
              ) : keyOk ? (
                <>A public key is set.</>
              ) : (
                <>
                  Neither <code className={code}>NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY</code> nor <code className={code}>NEXT_PUBLIC_SUPABASE_ANON_KEY</code> is set.
                </>
              )
            }
          />
        </ul>
        {has("placeholder") && (
          <p className="mt-3 rounded-xl bg-coral-50 px-3.5 py-2.5 text-sm font-medium text-coral-800">
            The values still look like the examples from <code className={code}>.env.example</code>. Replace them with your project&apos;s real values.
          </p>
        )}
      </div>

      <section className="rounded-[var(--radius-card)] bg-surface p-6 shadow-card ring-1 ring-line sm:p-8" aria-labelledby="steps">
        <h2 id="steps" className="text-xl font-extrabold tracking-tight text-ink">
          How to connect it
        </h2>
        <ol className="mt-5 space-y-5">
          <Step n={1} icon={Database} title="Create a Supabase project">
            Free at supabase.com. Any region works.
          </Step>
          <Step n={2} icon={Link2} title={`Run the ${MIGRATIONS.length} database files, in order`}>
            In Supabase, open <strong>SQL Editor</strong> and run each file from <code className={code}>supabase/migrations</code>:
            <ol className="mt-2 grid gap-1 sm:grid-cols-2">
              {MIGRATIONS.map((m, i) => (
                <li key={m} className="flex items-center gap-2 text-xs">
                  <span className="flex size-5 shrink-0 items-center justify-center rounded-full bg-ocean-50 text-[10px] font-bold text-ocean-700">{i + 1}</span>
                  <code className="truncate font-mono text-ink-soft">{m}</code>
                </li>
              ))}
            </ol>
          </Step>
          <Step n={3} icon={KeyRound} title="Add two lines to .env.local">
            Copy <code className={code}>.env.example</code> to <code className={code}>.env.local</code> in the project folder. Then paste the values from
            Supabase&apos;s <strong>Project Settings → API Keys</strong> page:
            <pre className="mt-2 overflow-x-auto rounded-xl bg-navy-900 p-3.5 font-mono text-[12.5px] leading-relaxed text-white/90">
              {"NEXT_PUBLIC_SUPABASE_URL=https://<your-project>.supabase.co\nNEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=sb_publishable_…"}
            </pre>
            <span className="mt-2 block text-xs">
              Older projects show an &ldquo;anon&rdquo; key instead; put it in <code className={code}>NEXT_PUBLIC_SUPABASE_ANON_KEY</code>. Never use a secret or service_role key.
            </span>
          </Step>
          <Step n={4} icon={PlayCircle} title="Restart the app">
            Stop and start <code className={code}>npm run dev</code> so it reads the new settings, then sign up.
          </Step>
        </ol>
        <p className="mt-6 text-sm text-ink-muted">
          Full walkthrough and a smoke test: <code className={code}>PROJECT_STATUS.md</code>.
        </p>
      </section>

      <div className="flex flex-col gap-4 rounded-[var(--radius-card)] border border-dashed border-violet-300 bg-violet-50/60 p-5 sm:flex-row sm:items-center">
        <div className="flex-1">
          <p className="font-bold text-ink">Want to look around first?</p>
          <p className="mt-0.5 text-sm text-ink-soft">The demo is a sample trip with made-up people and costs. Nothing in it is saved, and it isn&apos;t your data.</p>
        </div>
        <div className="flex gap-2">
          <ButtonLink href={DEMO_PATH} variant="secondary">
            <PlayCircle className="size-4" /> Preview the demo
          </ButtonLink>
          <Link href="/" className="inline-flex h-10 items-center px-2 text-sm font-semibold text-ink-muted hover:text-ink">
            Home
          </Link>
        </div>
      </div>
    </div>
  );
}

function Step({ n, icon: Icon, title, children }: { n: number; icon: typeof Database; title: string; children: React.ReactNode }) {
  return (
    <li className="flex gap-4">
      <span className="relative flex size-10 shrink-0 items-center justify-center rounded-2xl bg-ocean-50 text-ocean-600">
        <Icon className="size-5" />
        <span className="absolute -right-1 -top-1 flex size-5 items-center justify-center rounded-full bg-coral-600 text-[10px] font-bold text-white">{n}</span>
      </span>
      <div className="min-w-0 text-sm text-ink-soft">
        <p className="text-base font-bold text-ink">{title}</p>
        <div className="mt-1">{children}</div>
      </div>
    </li>
  );
}
