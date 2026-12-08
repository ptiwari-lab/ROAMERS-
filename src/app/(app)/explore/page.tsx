import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { ArrowRight, CalendarDays, Compass, Globe2, MapPin, Search, Star, Users, Wallet } from "lucide-react";
import type { PublicTripRow } from "@/lib/supabase/database.types";
import { CATEGORY_PHOTOS, PHOTOS, coverFor } from "@/lib/images";
import { Photo } from "@/components/media/photo";
import { requireUser } from "@/lib/auth";
import { listPublicTrips, type ExploreFilters } from "@/lib/data/group";
import { TRIP_CATEGORIES, tripCategoryLabel } from "@/lib/group/options";
import { formatMinor } from "@/lib/expenses/money";
import { parseAmountToMinor } from "@/lib/expenses/engine";
import { formatDateRange } from "@/lib/format";
import { Card } from "@/components/ui/card";
import { Button, ButtonLink } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Input, Select } from "@/components/ui/field";
import { MigrationNotice } from "@/components/settlement/migration-notice";
import { StatusBadge } from "@/components/group/explore-parts";

export const metadata: Metadata = { title: "Explore public trips" };

export default function ExplorePage({ searchParams }: PageProps<"/explore">) {
  return (
    <div className="space-y-8">
      <section className="relative isolate overflow-hidden rounded-[1.75rem] px-6 py-9 text-white shadow-card sm:px-10 sm:py-12">
        <Photo src={PHOTOS.ladakh} alt="" sizes="(min-width: 1280px) 1100px, 100vw" priority overlay="left" className="-z-10" />
        <p className="inline-flex items-center gap-2 text-sm font-bold text-sun-300">
          <Compass className="size-4" /> Explore
        </p>
        <h1 className="mt-2 max-w-2xl text-3xl font-extrabold tracking-tight sm:text-[42px] sm:leading-[1.1]">Find your next group adventure</h1>
        <p className="mt-3 max-w-xl text-white/85">
          Public trips that Team Leaders have opened up. See the plan, the dates and the places left. Members&apos; contact details are never shown.
        </p>
        <p className="absolute bottom-3 right-4 text-[11px] font-medium text-white/60">Pangong Tso, Ladakh</p>
      </section>
      <Suspense fallback={<ExploreSkeleton />}>
        <Results searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

function ExploreSkeleton() {
  return (
    <div className="space-y-6">
      <div className="h-24 animate-pulse rounded-[var(--radius-card)] bg-line/40" />
      <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
        {[0, 1, 2].map((i) => (
          <div key={i} className="h-80 animate-pulse rounded-[var(--radius-card)] bg-line/40" />
        ))}
      </div>
    </div>
  );
}

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";

async function Results({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const qs = new URLSearchParams(Object.entries(sp).flatMap(([k, v]) => (typeof v === "string" ? [[k, v]] : []))).toString();
  await requireUser(qs ? `/explore?${qs}` : "/explore");
  const budget = one(sp.budget).trim();
  const budgetMinor = budget ? parseAmountToMinor(budget, 2) : null;
  const f: ExploreFilters = {
    q: one(sp.q).slice(0, 100),
    from: /^\d{4}-\d{2}-\d{2}$/.test(one(sp.from)) ? one(sp.from) : undefined,
    to: /^\d{4}-\d{2}-\d{2}$/.test(one(sp.to)) ? one(sp.to) : undefined,
    category: TRIP_CATEGORIES.some((c) => c.value === one(sp.category)) ? one(sp.category) : undefined,
    space: one(sp.space) === "1",
    budgetMax: budgetMinor?.ok ? budgetMinor.value : undefined,
  };
  const { available, trips } = await listPublicTrips(f);
  if (!available) return <MigrationNotice file="20261208000007_group_travel.sql" />;
  const filtered = !!(f.q || f.from || f.to || f.category || f.space || f.budgetMax);

  return (
    <>
      <CategoryTiles active={f.category} q={f.q} />

      <Card className="p-4 sm:p-5">
        <form className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4" role="search" aria-label="Filter public trips">
          <label className="block sm:col-span-2">
            <span className="mb-1 block text-xs font-bold uppercase tracking-wide text-ink-muted">Destination</span>
            <span className="relative block">
              <MapPin className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-coral-500" />
              <Input name="q" defaultValue={f.q} placeholder="Place, origin or trip name" className="pl-9" />
            </span>
          </label>
          <label className="block">
            <span className="mb-1 block text-xs font-bold uppercase tracking-wide text-ink-muted">Category</span>
            <Select name="category" defaultValue={f.category ?? ""}>
              <option value="">Any category</option>
              {TRIP_CATEGORIES.map((c) => (
                <option key={c.value} value={c.value}>
                  {c.label}
                </option>
              ))}
            </Select>
          </label>
          <label className="block">
            <span className="mb-1 block text-xs font-bold uppercase tracking-wide text-ink-muted">Max budget (₹)</span>
            <Input name="budget" inputMode="decimal" defaultValue={budget} placeholder="Any" />
          </label>
          <label className="block">
            <span className="mb-1 block text-xs font-bold uppercase tracking-wide text-ink-muted">From</span>
            <Input type="date" name="from" defaultValue={f.from} aria-label="Travelling from" />
          </label>
          <label className="block">
            <span className="mb-1 block text-xs font-bold uppercase tracking-wide text-ink-muted">Until</span>
            <Input type="date" name="to" defaultValue={f.to} aria-label="Travelling until" />
          </label>
          <div className="flex items-end justify-between gap-3 sm:col-span-2">
            <label className="flex items-center gap-1.5 whitespace-nowrap text-sm font-medium text-ink-soft">
              <input type="checkbox" name="space" value="1" defaultChecked={f.space} className="size-4 accent-coral-600" /> Has space
            </label>
            <Button type="submit">
              <Search className="size-4" /> Search
            </Button>
          </div>
        </form>
        {f.budgetMax !== undefined && <p className="mt-2 text-xs text-ink-muted">Budget filter only matches trips whose leader chose to show a budget (per person if set, otherwise the total).</p>}
      </Card>

      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-xl font-extrabold tracking-tight text-ink">
          {filtered ? "Matching trips" : "All public trips"} <span className="ml-1 text-base font-semibold text-ink-muted">{trips.length}</span>
        </h2>
        {filtered && (
          <Link href="/explore" className="text-sm font-semibold text-ocean-700 hover:underline">
            Clear filters
          </Link>
        )}
      </div>

      {trips.length === 0 ? (
        <EmptyState
          icon={Globe2}
          title={filtered ? "No public trips match" : "No public trips yet"}
          description={filtered ? "Try fewer filters, or a nearby destination." : "When a Team Leader makes a trip public (trip Settings → Visibility & joining), it appears here."}
          action={
            filtered ? (
              <ButtonLink href="/explore" variant="secondary">
                Clear filters
              </ButtonLink>
            ) : (
              <ButtonLink href="/trips/new">Start a trip</ButtonLink>
            )
          }
        />
      ) : (
        <ul className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
          {trips.map((t) => (
            <li key={t.id}>
              <PublicTripCard t={t} />
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

function PublicTripCard({ t }: { t: PublicTripRow }) {
  const cover = coverFor({ destination: t.destination, name: t.name, category: t.category, seed: t.id, chosen: t.cover_photo });
  const taken = t.capacity ? Math.min(100, Math.round((t.member_count / t.capacity) * 100)) : null;
  const cta =
    t.my_status === "member"
      ? "Open trip"
      : t.my_status === "pending" || t.my_status === "waitlisted"
        ? "View request"
        : !t.registration_open
          ? "View trip"
          : t.spots_left === 0
            ? "Join the waitlist"
            : t.join_mode === "open"
              ? "Join trip"
              : "Request to join";
  return (
    <Link
      href={`/explore/${t.id}`}
      className="group flex h-full flex-col overflow-hidden rounded-[var(--radius-card)] border border-line bg-surface shadow-card card-lift focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ocean-500"
    >
      <div className="relative h-44 shrink-0">
        <Photo src={cover.src} alt={cover.exact ? (cover.label ?? "") : ""} sizes="(min-width: 1280px) 33vw, (min-width: 640px) 50vw, 100vw" overlay="bottom" zoom />
        <div className="absolute left-3 top-3 flex flex-wrap gap-1.5">
          {t.category && <span className="rounded-full bg-white/95 px-2.5 py-1 text-xs font-bold text-ink shadow-sm">{tripCategoryLabel(t.category)}</span>}
        </div>
        <p className="absolute inset-x-4 bottom-3 flex items-center gap-1 truncate text-sm font-semibold text-white">
          <MapPin className="size-4 shrink-0" /> {t.origin} → {t.destination}
        </p>
      </div>
      <div className="flex flex-1 flex-col p-4">
        <div>
          <StatusBadge t={t} />
        </div>
        <h3 className="mt-2 break-words text-lg font-extrabold leading-snug tracking-tight text-ink group-hover:text-coral-700">{t.name}</h3>
        {t.description && <p className="mt-1 line-clamp-2 break-words text-sm text-ink-muted">{t.description}</p>}
        <dl className="mt-3 space-y-1.5 text-sm text-ink-soft">
          <div className="flex items-center gap-2">
            <CalendarDays className="size-4 shrink-0 text-ocean-500" /> <dt className="sr-only">Dates</dt>
            <dd>{formatDateRange(t.start_date, t.end_date)}</dd>
          </div>
          <div className="flex items-center gap-2">
            <Star className="size-4 shrink-0 text-sun-500" /> <dt className="sr-only">Team Leader</dt>
            <dd>
              Led by <span className="font-semibold text-ink">{t.leader_name}</span>
            </dd>
          </div>
          {(t.budget_per_person ?? t.budget_total) !== null && (
            <div className="flex items-center gap-2">
              <Wallet className="size-4 shrink-0 text-brand-600" /> <dt className="sr-only">Budget</dt>
              <dd className="tabular-nums">
                {t.budget_per_person !== null ? `${formatMinor(t.budget_per_person, t.currency)} per person` : `${formatMinor(t.budget_total!, t.currency)} total`}
              </dd>
            </div>
          )}
        </dl>
        <div className="mt-auto pt-4">
          <div className="flex items-center justify-between text-xs font-semibold text-ink-muted">
            <span className="inline-flex items-center gap-1">
              <Users className="size-3.5" /> {t.capacity === null ? `${t.member_count} going` : `${t.spots_left} of ${t.capacity} places left`}
            </span>
          </div>
          {taken !== null && (
            <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-canvas" aria-hidden>
              <div className={`h-full rounded-full ${t.spots_left === 0 ? "bg-coral-500" : "bg-brand-500"}`} style={{ width: `${taken}%` }} />
            </div>
          )}
          <span className="mt-4 flex h-10 items-center justify-center gap-1.5 rounded-xl bg-coral-50 text-sm font-bold text-coral-700 transition group-hover:bg-coral-600 group-hover:text-white">
            {cta} <ArrowRight className="size-4" />
          </span>
        </div>
      </div>
    </Link>
  );
}

const TILE_CATS = ["pilgrimage", "mountains", "beach", "trekking", "adventure", "wildlife", "heritage", "road_trip"] as const;
const TILE_LABEL: Record<string, string> = {
  pilgrimage: "Pilgrimage",
  mountains: "Mountains",
  beach: "Beaches",
  trekking: "Trekking",
  adventure: "Camping",
  wildlife: "Wildlife",
  heritage: "Heritage",
  road_trip: "Road trips",
};

function CategoryTiles({ active, q }: { active?: string; q?: string }) {
  return (
    <nav aria-label="Browse by category">
      <ul className="-mx-4 flex gap-3 overflow-x-auto px-4 pb-1 sm:mx-0 sm:grid sm:grid-cols-4 sm:px-0 lg:grid-cols-8 [scrollbar-width:none]">
        {TILE_CATS.map((c) => {
          const on = active === c;
          const href = on ? (q ? `/explore?q=${encodeURIComponent(q)}` : "/explore") : `/explore?category=${c}${q ? `&q=${encodeURIComponent(q)}` : ""}`;
          return (
            <li key={c} className="w-28 shrink-0 sm:w-auto">
              <Link
                href={href}
                aria-current={on ? "true" : undefined}
                className={`group relative flex aspect-square overflow-hidden rounded-2xl shadow-card transition sm:aspect-[4/3] lg:aspect-square ${on ? "ring-4 ring-coral-500 ring-offset-2 ring-offset-canvas" : "card-lift"}`}
              >
                <Photo src={PHOTOS[CATEGORY_PHOTOS[c]!]} alt="" sizes="(min-width: 1024px) 12vw, (min-width: 640px) 25vw, 112px" overlay="bottom" zoom />
                <span className="relative mt-auto p-2.5 text-sm font-bold text-white">{TILE_LABEL[c]}</span>
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
