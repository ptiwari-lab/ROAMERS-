"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowRight,
  CalendarDays,
  Compass,
  Globe2,
  ImageIcon,
  Loader2,
  Lock,
  MapPin,
  PiggyBank,
  Star,
  Users,
  Wallet,
  type LucideIcon,
} from "lucide-react";
import type { CurrencyCode, NewTripInput } from "@/lib/types";
import type { JoinMode, TripCategory } from "@/lib/supabase/database.types";
import { CURRENCIES, cn, formatDateRange, tripLengthDays } from "@/lib/format";
import { createTrip } from "@/lib/actions/trips";
import { updateTripSharing } from "@/lib/actions/group";
import { minorDigits, parseAmountToMinor } from "@/lib/expenses/engine";
import { TRIP_CATEGORIES } from "@/lib/group/options";
import { coverFor, type PhotoKey } from "@/lib/images";
import { Photo } from "@/components/media/photo";
import { CoverPicker } from "@/components/trips/cover-picker";
import { Button } from "@/components/ui/button";
import { Field, Input, Select, Textarea } from "@/components/ui/field";

type Errors = Partial<Record<keyof NewTripInput | "description" | "capacity", string>>;

const empty: NewTripInput = { name: "", origin: "", destination: "", startDate: "", endDate: "", currency: "INR" };

function validate(v: NewTripInput): Errors {
  const e: Errors = {};
  if (!v.name.trim()) e.name = "Give your trip a name.";
  if (!v.origin.trim()) e.origin = "Where are you starting from?";
  if (!v.destination.trim()) e.destination = "Where are you headed?";
  if (!v.startDate) e.startDate = "Pick a start date.";
  if (!v.endDate) e.endDate = "Pick an end date.";
  else if (v.startDate && v.endDate < v.startDate) e.endDate = "End date must be on or after the start date.";
  return e;
}

function Section({ n, icon: Icon, tone, title, hint, children }: { n: number; icon: LucideIcon; tone: string; title: string; hint?: string; children: React.ReactNode }) {
  return (
    <section className="rounded-[var(--radius-card)] bg-surface p-5 shadow-card ring-1 ring-line sm:p-7" aria-labelledby={`step-${n}`}>
      <div className="mb-5 flex items-start gap-3.5">
        <span className={cn("relative flex size-11 shrink-0 items-center justify-center rounded-2xl", tone)}>
          <Icon className="size-5" />
          <span className="absolute -left-1.5 -top-1.5 flex size-5 items-center justify-center rounded-full bg-navy-800 text-[10px] font-bold text-white">{n}</span>
        </span>
        <div>
          <h2 id={`step-${n}`} className="text-lg font-extrabold tracking-tight text-ink">
            {title}
          </h2>
          {hint && <p className="text-sm text-ink-muted">{hint}</p>}
        </div>
      </div>
      {children}
    </section>
  );
}

function Choice({ checked, onChange, icon: Icon, title, body, name }: { checked: boolean; onChange: () => void; icon: LucideIcon; title: string; body: string; name: string }) {
  return (
    <label
      className={cn(
        "flex cursor-pointer gap-3 rounded-2xl border-2 p-4 transition",
        checked ? "border-coral-500 bg-coral-50/60" : "border-line hover:border-line-strong",
      )}
    >
      <input type="radio" name={name} className="mt-1 size-4 accent-coral-600" checked={checked} onChange={onChange} />
      <span>
        <span className="flex items-center gap-1.5 font-bold text-ink">
          <Icon className={cn("size-4", checked ? "text-coral-600" : "text-ink-muted")} /> {title}
        </span>
        <span className="mt-0.5 block text-sm text-ink-muted">{body}</span>
      </span>
    </label>
  );
}

export function CreateTripForm({ supabaseConnected }: { supabaseConnected: boolean }) {
  const router = useRouter();
  const [values, setValues] = useState<NewTripInput>(empty);
  const [budget, setBudget] = useState("");
  const [coverKey, setCoverKey] = useState<PhotoKey | null>(null);
  const [visibility, setVisibility] = useState<"private" | "public">("private");
  const [joinMode, setJoinMode] = useState<JoinMode>("approval");
  const [capacity, setCapacity] = useState("");
  const [category, setCategory] = useState<TripCategory | "">("");
  const [description, setDescription] = useState("");
  const [errors, setErrors] = useState<Errors>({});
  const [result, setResult] = useState<{ kind: "warning" | "error"; message: string; tripId?: string } | null>(null);
  const [pending, startTransition] = useTransition();

  const set = <K extends keyof NewTripInput>(key: K, value: NewTripInput[K]) => {
    setValues((v) => ({ ...v, [key]: value }));
    if (errors[key]) setErrors((e) => ({ ...e, [key]: undefined }));
    setResult(null);
  };

  const onSubmit = (ev: React.FormEvent) => {
    ev.preventDefault();
    const e = validate(values);
    if (visibility === "public" && !description.trim()) e.description = "Public trips need a short description so people know what they're joining.";
    const cap = capacity.trim() ? Number(capacity) : null;
    if (visibility === "public" && cap !== null && (!Number.isInteger(cap) || cap < 1 || cap > 500)) e.capacity = "Enter a number from 1 to 500, or leave it empty.";
    setErrors(e);
    if (Object.keys(e).length) {
      document.getElementById(Object.keys(e)[0]!)?.focus();
      return;
    }
    let budgetMinor: number | null = null;
    if (budget.trim()) {
      const b = parseAmountToMinor(budget, minorDigits(values.currency));
      if (!b.ok) return setResult({ kind: "error", message: "Budget: enter an amount like 50000 (or leave it empty)." });
      budgetMinor = b.value;
    }
    startTransition(async () => {
      const res = await createTrip({ ...values, budgetMinor, coverPhoto: coverKey });
      if (!res.ok || !res.data) {
        setResult({ kind: supabaseConnected ? "error" : "warning", message: res.ok ? "Trip could not be created." : res.error });
        return;
      }
      const id = res.data.id;
      if (visibility === "public") {
        // Same checked server action the trip's Settings page uses.
        const shared = await updateTripSharing(id, {
          visibility: "public",
          joinMode,
          capacity: cap,
          registrationClosesOn: null,
          description: description.trim(),
          category: category || null,
          minAge: null,
          requirements: "",
          showBudget: false,
        });
        if (!shared.ok) {
          setResult({ kind: "warning", message: `Your trip was created, but it couldn't be made public: ${shared.error} You can try again from the trip's Settings.`, tripId: id });
          return;
        }
      }
      router.push(`/trips/${id}`);
    });
  };

  const datesValid = values.startDate && values.endDate && values.endDate >= values.startDate;
  const auto = coverFor({ destination: values.destination, name: values.name, seed: "new-trip" });
  const cover = coverFor({ destination: values.destination, name: values.name, seed: "new-trip", chosen: coverKey });
  const err = (k: keyof Errors) => errors[k];

  return (
    <form onSubmit={onSubmit} noValidate className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
      <div className="min-w-0 space-y-5">
        <Section n={1} icon={Compass} tone="bg-coral-50 text-coral-600" title="The basics" hint="Something the whole group will recognise.">
          <Field label="Trip name" htmlFor="name" error={err("name")}>
            <Input id="name" placeholder="e.g. Goa with the college gang" value={values.name} onChange={(e) => set("name", e.target.value)} aria-invalid={!!err("name")} autoComplete="off" />
          </Field>
        </Section>

        <Section n={2} icon={MapPin} tone="bg-ocean-50 text-ocean-600" title="Where and when" hint="You can add stops in between on the Itinerary tab.">
          <div className="grid gap-5 sm:grid-cols-2">
            <Field label="Origin" htmlFor="origin" error={err("origin")}>
              <Input id="origin" placeholder="e.g. Mumbai" value={values.origin} onChange={(e) => set("origin", e.target.value)} aria-invalid={!!err("origin")} />
            </Field>
            <Field label="Destination" htmlFor="destination" error={err("destination")}>
              <Input id="destination" placeholder="e.g. Goa" value={values.destination} onChange={(e) => set("destination", e.target.value)} aria-invalid={!!err("destination")} />
            </Field>
            <Field label="Start date" htmlFor="startDate" error={err("startDate")}>
              <Input id="startDate" type="date" value={values.startDate} onChange={(e) => set("startDate", e.target.value)} aria-invalid={!!err("startDate")} />
            </Field>
            <Field label="End date" htmlFor="endDate" error={err("endDate")}>
              <Input id="endDate" type="date" min={values.startDate || undefined} value={values.endDate} onChange={(e) => set("endDate", e.target.value)} aria-invalid={!!err("endDate")} />
            </Field>
          </div>
        </Section>

        <Section n={3} icon={ImageIcon} tone="bg-sun-50 text-sun-800" title="Cover photo" hint="Automatic picks a photo of your destination when we have one. Or choose your own.">
          <CoverPicker value={coverKey} onChange={setCoverKey} autoPreview={{ src: auto.src, label: auto.exact ? auto.label : null }} />
        </Section>

        <Section n={4} icon={Users} tone="bg-brand-50 text-brand-700" title="Who can join" hint="You can change all of this later in Settings.">
          <div className="grid gap-3 sm:grid-cols-2">
            <Choice name="visibility" checked={visibility === "private"} onChange={() => setVisibility("private")} icon={Lock} title="Private" body="Invite only. People join with your link or code." />
            <Choice name="visibility" checked={visibility === "public"} onChange={() => setVisibility("public")} icon={Globe2} title="Public" body="Listed on Explore so travellers can find and join it." />
          </div>
          {visibility === "public" && (
            <div className="mt-5 grid gap-5 rounded-2xl bg-canvas p-4 sm:grid-cols-2 sm:p-5">
              <div className="grid gap-3 sm:col-span-2 sm:grid-cols-2">
                <Choice name="join-mode" checked={joinMode === "approval"} onChange={() => setJoinMode("approval")} icon={Star} title="Approval required" body="You review each request first." />
                <Choice name="join-mode" checked={joinMode === "open"} onChange={() => setJoinMode("open")} icon={Users} title="Open" body="Anyone can join while places are left." />
              </div>
              <Field label="Trip category" htmlFor="category">
                <Select id="category" value={category} onChange={(e) => setCategory(e.target.value as TripCategory | "")}>
                  <option value="">Choose a category</option>
                  {TRIP_CATEGORIES.map((c) => (
                    <option key={c.value} value={c.value}>
                      {c.label}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Maximum participants (optional)" htmlFor="capacity" error={err("capacity")}>
                <Input id="capacity" inputMode="numeric" value={capacity} onChange={(e) => setCapacity(e.target.value)} placeholder="e.g. 12" />
              </Field>
              <Field label="Short description" htmlFor="description" error={err("description")} className="sm:col-span-2">
                <Textarea id="description" rows={3} value={description} maxLength={2000} onChange={(e) => setDescription(e.target.value)} placeholder="What's the plan? Who would enjoy it?" />
              </Field>
            </div>
          )}
          <p className="mt-4 flex gap-2.5 rounded-2xl bg-sun-50 px-4 py-3 text-sm text-ink-soft">
            <Star className="mt-0.5 size-4 shrink-0 text-sun-500" />
            <span>
              <strong className="font-semibold text-ink">You&apos;ll be the Team Leader</strong> and an admin: you manage group expenses, the budget and who can join.
              You can hand leadership to someone else on the Members page once they&apos;ve joined.
            </span>
          </p>
        </Section>

        <Section n={5} icon={PiggyBank} tone="bg-violet-50 text-violet-700" title="Money" hint="Everything on this trip is recorded in one currency.">
          <div className="grid gap-5 sm:grid-cols-2">
            <Field label="Currency" htmlFor="currency">
              <Select id="currency" value={values.currency} onChange={(e) => set("currency", e.target.value as CurrencyCode)}>
                {CURRENCIES.map((c) => (
                  <option key={c.code} value={c.code}>
                    {c.code} — {c.label}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label={`Total budget (${values.currency}, optional)`} htmlFor="budget" hint="Alerts at 75%, 90% and 100%.">
              <Input id="budget" inputMode="decimal" value={budget} onChange={(e) => setBudget(e.target.value)} placeholder="e.g. 60000" />
            </Field>
          </div>
        </Section>

        {result && (
          <div
            role="status"
            className={cn(
              "flex gap-3 rounded-2xl border p-4 text-sm",
              result.kind === "warning" ? "border-sun-200 bg-sun-50 text-sun-800" : "border-coral-200 bg-coral-50 text-coral-800",
            )}
          >
            <AlertTriangle className="mt-0.5 size-4 shrink-0" />
            <p>
              {result.message}{" "}
              {result.tripId && (
                <Link href={`/trips/${result.tripId}`} className="font-semibold underline">
                  Open the trip
                </Link>
              )}
            </p>
          </div>
        )}
      </div>

      <aside className="space-y-4 lg:sticky lg:top-6 lg:self-start">
        <div className="overflow-hidden rounded-[var(--radius-card)] bg-surface shadow-card ring-1 ring-line">
          <div className="relative h-44">
            <Photo src={cover.src} alt="" sizes="340px" overlay="bottom" />
            <span className="absolute left-3 top-3 inline-flex items-center gap-1 rounded-full bg-white/95 px-2.5 py-1 text-xs font-bold text-ink">
              {visibility === "public" ? <Globe2 className="size-3 text-ocean-600" /> : <Lock className="size-3" />}
              {visibility === "public" ? "Public" : "Private"}
            </span>
            <div className="absolute inset-x-4 bottom-3 text-white">
              <p className="truncate text-lg font-extrabold">{values.name.trim() || "Untitled trip"}</p>
              <p className="truncate text-xs text-white/80">{cover.exact ? cover.label : values.destination.trim() ? "Scenic photo (we don't have this place yet)" : "Type a destination"}</p>
            </div>
          </div>
          <dl className="space-y-2.5 p-5 text-sm text-ink-soft">
            <div className="flex items-center gap-2">
              <MapPin className="size-4 text-coral-500" />
              <dt className="sr-only">Route</dt>
              <dd className="flex min-w-0 items-center gap-1.5">
                <span className="truncate">{values.origin.trim() || "Origin"}</span> <ArrowRight className="size-3.5 shrink-0 text-ink-muted" />{" "}
                <span className="truncate">{values.destination.trim() || "Destination"}</span>
              </dd>
            </div>
            <div className="flex items-center gap-2">
              <CalendarDays className="size-4 text-ocean-500" />
              <dt className="sr-only">Dates</dt>
              <dd>{datesValid ? `${formatDateRange(values.startDate, values.endDate)} · ${tripLengthDays(values.startDate, values.endDate)} days` : "Dates not set"}</dd>
            </div>
            <div className="flex items-center gap-2">
              <Wallet className="size-4 text-brand-600" />
              <dt className="sr-only">Budget</dt>
              <dd>
                {values.currency}
                {budget.trim() ? ` · budget ${budget.trim()}` : ""}
              </dd>
            </div>
          </dl>
          <div className="border-t border-line p-5">
            <Button type="submit" size="lg" disabled={pending} className="w-full">
              {pending ? <Loader2 className="size-4 animate-spin" /> : null}
              Create trip
              {!pending && <ArrowRight className="size-4" />}
            </Button>
            <p className="mt-2 text-center text-xs text-ink-muted">
              {supabaseConnected ? "You'll get an invite link to share with your crew." : "Database not connected, so trips can't be saved yet."}
            </p>
          </div>
        </div>
      </aside>
    </form>
  );
}
