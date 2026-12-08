import Link from "next/link";
import { AlertTriangle, ArrowRight, Bell, CalendarDays, Compass, HandCoins, Heart, Receipt, Star, UserPlus, Users } from "lucide-react";
import type { DashboardGroup } from "@/lib/data/group";
import { listPublicTrips } from "@/lib/data/group";
import type { NotificationRow } from "@/lib/supabase/database.types";
import { INTERESTS, TRIP_CATEGORIES, tripCategoryLabel } from "@/lib/group/options";
import { formatMinor } from "@/lib/expenses/money";
import { formatDate, formatDateRange } from "@/lib/format";
import { CATEGORY_PHOTOS, DESTINATIONS, PHOTOS, coverFor, type Destination } from "@/lib/images";
import { Card } from "@/components/ui/card";
import { LocalTime } from "@/components/ui/local-time";
import { Photo } from "@/components/media/photo";

function PanelTitle({ icon: Icon, title, action, tone }: { icon: typeof Bell; title: string; action?: React.ReactNode; tone: string }) {
  return (
    <div className="flex items-center justify-between gap-3 px-5 pt-5">
      <h2 className="flex items-center gap-2 font-bold text-ink">
        <span className={`flex size-8 items-center justify-center rounded-xl ${tone}`}>
          <Icon className="size-4" />
        </span>
        {title}
      </h2>
      {action}
    </div>
  );
}

// ---------- Money --------------------------------------------------------------------------
export function MoneyPanel({
  ok,
  iOwe,
  owedToMe,
  payments,
  budgetAlerts,
}: {
  ok: boolean;
  iOwe: Record<string, number>;
  owedToMe: Record<string, number>;
  payments: number;
  budgetAlerts: DashboardGroup["budgetAlerts"];
}) {
  const sums = (m: Record<string, number>) => Object.entries(m).map(([c, v]) => formatMinor(v, c));
  const owe = sums(iOwe);
  const owed = sums(owedToMe);
  return (
    <Card>
      <PanelTitle icon={HandCoins} title="Money overview" tone="bg-brand-50 text-brand-700" />
      {!ok ? (
        <p className="px-5 pb-5 pt-3 text-sm text-ink-muted">Balances appear once the expenses part of the database is set up.</p>
      ) : (
        <div className="space-y-3 p-5">
          <div className="grid grid-cols-2 gap-3">
            <div className="rounded-2xl bg-coral-50 p-3.5">
              <p className="text-xs font-bold uppercase tracking-wide text-coral-700">You owe</p>
              {owe.length ? (
                owe.map((s) => (
                  <p key={s} className="mt-1 break-words text-lg font-extrabold tabular-nums text-ink">
                    {s}
                  </p>
                ))
              ) : (
                <p className="mt-1 text-lg font-extrabold text-ink">Nothing</p>
              )}
            </div>
            <div className="rounded-2xl bg-brand-50 p-3.5">
              <p className="text-xs font-bold uppercase tracking-wide text-brand-700">You&apos;re owed</p>
              {owed.length ? (
                owed.map((s) => (
                  <p key={s} className="mt-1 break-words text-lg font-extrabold tabular-nums text-ink">
                    {s}
                  </p>
                ))
              ) : (
                <p className="mt-1 text-lg font-extrabold text-ink">Nothing</p>
              )}
            </div>
          </div>
          <p className="text-sm text-ink-soft">
            {payments === 0 ? "No payments for you to make. You're settled up." : `${payments} suggested payment${payments === 1 ? "" : "s"} involve${payments === 1 ? "s" : ""} you. See each trip's Settlement tab.`}
          </p>
          {budgetAlerts.map((b) => (
            <Link key={b.tripId} href={`/trips/${b.tripId}`} className="flex items-start gap-2 rounded-xl bg-sun-50 p-3 text-sm text-sun-800 hover:bg-sun-100">
              <AlertTriangle className="mt-0.5 size-4 shrink-0" />
              <span>
                <strong className="font-bold">{b.tripName}</strong> {b.level === 100 ? "has reached or gone over its budget." : `has used ${b.level}% of its budget.`}
              </span>
            </Link>
          ))}
        </div>
      )}
    </Card>
  );
}

// ---------- Activity --------------------------------------------------------------------------
export function ActivityPanel({ g, notifications, upcoming }: { g: DashboardGroup; notifications: NotificationRow[]; upcoming: { id: string; name: string; startDate: string }[] }) {
  const todo = g.pendingRequests.length + g.joinRequests.length;
  return (
    <Card>
      <PanelTitle
        icon={Bell}
        title="Activity"
        tone="bg-ocean-50 text-ocean-600"
        action={
          <Link href="/notifications" className="text-sm font-semibold text-ocean-700 hover:underline">
            {g.unread > 0 ? `${g.unread} unread` : "All"}
          </Link>
        }
      />
      <div className="p-5 pt-3">
        {todo > 0 && (
          <>
            <p className="text-xs font-bold uppercase tracking-wide text-coral-700">Needs your answer · {todo}</p>
            <ul className="mt-1 divide-y divide-line">
              {g.pendingRequests.map((r) => (
                <Row key={`r-${r.requestId}`} href={`/trips/${r.tripId}/expenses#request-${r.requestId}`} icon={<Receipt className="size-4 text-coral-600" />}>
                  {r.kind === "compulsory" ? "Compulsory" : "Optional"} expense <strong className="font-semibold text-ink">{r.title}</strong> ({r.tripName}): your share{" "}
                  <span className="font-semibold tabular-nums text-ink">{formatMinor(r.share, r.currency)}</span>
                  {r.deadline && (
                    <span className="text-ink-muted">
                      {" "}
                      · by <LocalTime iso={r.deadline} />
                    </span>
                  )}
                </Row>
              ))}
              {g.joinRequests.map((j) => (
                <Row key={`j-${j.id}`} href={`/trips/${j.tripId}/members`} icon={<UserPlus className="size-4 text-ocean-600" />}>
                  <strong className="font-semibold text-ink">{j.name}</strong> {j.status === "waitlisted" ? "is on the waitlist for" : "asked to join"} {j.tripName}
                </Row>
              ))}
            </ul>
          </>
        )}

        {upcoming.length > 0 && (
          <>
            <p className="mt-3 text-xs font-bold uppercase tracking-wide text-ink-muted">Coming up</p>
            <ul className="mt-1 divide-y divide-line">
              {upcoming.map((t) => (
                <Row key={t.id} href={`/trips/${t.id}`} icon={<CalendarDays className="size-4 text-sun-700" />}>
                  <strong className="font-semibold text-ink">{t.name}</strong> starts {formatDate(t.startDate, { day: "numeric", month: "short", year: "numeric" })}
                </Row>
              ))}
            </ul>
          </>
        )}

        <p className="mt-3 text-xs font-bold uppercase tracking-wide text-ink-muted">Recent</p>
        {notifications.length === 0 ? (
          <p className="mt-2 text-sm text-ink-muted">No notifications yet. Requests, join requests and budget alerts will show up here.</p>
        ) : (
          <ul className="mt-1 divide-y divide-line">
            {notifications.map((n) => (
              <li key={n.id} className="flex gap-2.5 py-2.5 text-sm">
                <span className={`mt-1.5 size-2 shrink-0 rounded-full ${n.read_at ? "bg-line-strong" : "bg-coral-500"}`} aria-label={n.read_at ? undefined : "Unread"} />
                <span className="min-w-0">
                  <span className={`block break-words ${n.read_at ? "text-ink-soft" : "font-semibold text-ink"}`}>{n.title}</span>
                  <span className="text-xs text-ink-muted">
                    <LocalTime iso={n.created_at} />
                  </span>
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </Card>
  );
}

function Row({ href, icon, children }: { href: string; icon: React.ReactNode; children: React.ReactNode }) {
  return (
    <li>
      <Link href={href} className="group flex items-center gap-3 py-2.5 text-sm text-ink-soft hover:text-ink">
        <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-canvas">{icon}</span>
        <span className="min-w-0 flex-1 break-words">{children}</span>
        <ArrowRight className="size-4 shrink-0 text-ink-muted transition group-hover:translate-x-0.5" />
      </Link>
    </li>
  );
}

// ---------- Explore preview -----------------------------------------------------------------
/** A few real public trips the user isn't already on. */
export async function PublicTripsPreview({ exclude }: { exclude: string[] }) {
  const { available, trips } = await listPublicTrips({ space: false });
  const list = trips.filter((t) => !exclude.includes(t.id)).slice(0, 3);
  if (!available) return null;
  if (list.length === 0) {
    return (
      <p className="rounded-[var(--radius-card)] border border-dashed border-line-strong bg-surface/70 p-5 text-sm text-ink-muted">
        No public trips to join right now. Leaders can make a trip public from its Settings tab.
      </p>
    );
  }
  return (
    <ul className="grid gap-4 md:grid-cols-3">
      {list.map((t) => {
        const cover = coverFor({ destination: t.destination, name: t.name, category: t.category, seed: t.id, chosen: t.cover_photo });
        return (
          <li key={t.id}>
            <Link href={`/explore/${t.id}`} className="group flex h-full overflow-hidden rounded-[var(--radius-card)] border border-line bg-surface shadow-card card-lift md:flex-col">
              <div className="relative w-28 shrink-0 md:h-32 md:w-auto">
                <Photo src={cover.src} alt="" sizes="(min-width: 768px) 30vw, 112px" zoom />
              </div>
              <div className="min-w-0 p-4 text-sm">
                {t.category && <p className="text-xs font-bold uppercase tracking-wide text-coral-600">{tripCategoryLabel(t.category)}</p>}
                <p className="truncate font-bold text-ink">{t.name}</p>
                <p className="mt-1 flex items-center gap-1.5 text-ink-soft">
                  <CalendarDays className="size-3.5 text-ink-muted" /> {formatDateRange(t.start_date, t.end_date)}
                </p>
                <p className="mt-0.5 flex items-center gap-1.5 text-ink-soft">
                  <Star className="size-3.5 text-sun-500" /> {t.leader_name}
                  <span className="text-ink-muted">·</span>
                  <Users className="size-3.5 text-ink-muted" /> {t.spots_left === null ? `${t.member_count} going` : `${t.spots_left} left`}
                </p>
              </div>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

const INTEREST_VIBES: Record<string, string[]> = {
  pilgrimage: ["pilgrimage"],
  spiritual: ["pilgrimage", "adventure"],
  mountains: ["mountains"],
  trekking: ["adventure", "mountains"],
  camping: ["adventure"],
  beaches: ["beach"],
  history: ["heritage"],
  food_culture: ["cultural", "city"],
  road_trips: ["road_trip"],
  wildlife: ["wildlife"],
};
const POPULAR = ["ladakh", "goa", "kerala", "jaipur"];

/** Destination ideas from the user's (private) interests; popular picks otherwise. */
export function recommendDestinations(interests: string[]): { list: Destination[]; personal: boolean } {
  const vibes = interests.flatMap((i) => INTEREST_VIBES[i] ?? []);
  if (vibes.length === 0) return { list: POPULAR.map((k) => DESTINATIONS.find((d) => d.key === k)!), personal: false };
  const picked: Destination[] = [];
  // Round-robin across the chosen vibes so one interest doesn't crowd out the rest.
  for (let round = 0; picked.length < 4 && round < 6; round++) {
    for (const v of vibes) {
      const d = DESTINATIONS.filter((x) => x.vibe === v && !picked.includes(x))[0];
      if (d && picked.length < 4) picked.push(d);
    }
  }
  for (const k of POPULAR) if (picked.length < 4) {
    const d = DESTINATIONS.find((x) => x.key === k)!;
    if (!picked.includes(d)) picked.push(d);
  }
  return { list: picked, personal: true };
}

export function DestinationIdeas({ interests, onboarded }: { interests: string[]; onboarded: boolean }) {
  const { list, personal } = recommendDestinations(interests);
  const labels = interests.map((i) => INTERESTS.find((x) => x.value === i)?.label).filter(Boolean);
  return (
    <div>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <p className="text-sm font-semibold text-ink-soft">
          {personal ? (
            <>
              <Heart className="mr-1 inline size-4 text-coral-500" />
              Picked for your interests: {labels.slice(0, 3).join(", ")}
              {labels.length > 3 ? "…" : ""}
            </>
          ) : (
            "Popular with groups"
          )}
        </p>
        <Link href="/profile" className="text-sm font-semibold text-ocean-700 hover:underline">
          {personal ? "Edit interests" : onboarded ? "Add travel interests" : "Tell us what you enjoy"}
        </Link>
      </div>
      <ul className="mt-3 grid grid-cols-2 gap-3 lg:grid-cols-4">
        {list.map((d) => (
          <li key={d.key}>
            <Link href={`/explore?q=${encodeURIComponent(d.match[0]!)}`} className="group relative flex aspect-[4/3] overflow-hidden rounded-2xl shadow-card card-lift">
              <Photo src={PHOTOS[d.key]} alt={d.name} sizes="(min-width: 1024px) 20vw, 45vw" overlay="bottom" zoom />
              <span className="relative mt-auto p-3 text-white">
                <span className="block font-bold leading-tight">{d.name}</span>
                <span className="block text-xs text-white/80">{d.tagline}</span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function CategoryChips() {
  const cats = TRIP_CATEGORIES.filter((c) => c.value !== "other");
  return (
    <ul className="flex gap-2 overflow-x-auto pb-1 [scrollbar-width:none]">
      {cats.map((c) => (
        <li key={c.value} className="shrink-0">
          <Link
            href={`/explore?category=${c.value}`}
            className="group flex items-center gap-2 rounded-full border border-line bg-surface py-1 pl-1 pr-3.5 text-sm font-semibold text-ink-soft shadow-card transition hover:border-ocean-300 hover:text-ink"
          >
            <span className="relative size-8 overflow-hidden rounded-full">
              <Photo src={PHOTOS[CATEGORY_PHOTOS[c.value]!]} alt="" sizes="32px" />
            </span>
            {c.label.split(" / ")[0]}
          </Link>
        </li>
      ))}
    </ul>
  );
}

export function ExploreHeader() {
  return (
    <div className="flex flex-wrap items-end justify-between gap-3">
      <div>
        <h2 className="flex items-center gap-2 text-xl font-extrabold tracking-tight text-ink">
          <Compass className="size-6 text-coral-500" /> Explore trips
        </h2>
        <p className="mt-0.5 text-sm text-ink-muted">Public group trips you can join, and ideas for where to go next.</p>
      </div>
      <Link href="/explore" className="inline-flex items-center gap-1 text-sm font-semibold text-ocean-700 hover:underline">
        Browse all <ArrowRight className="size-4" />
      </Link>
    </div>
  );
}
