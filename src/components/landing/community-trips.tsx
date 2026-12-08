import Link from "next/link";
import { CalendarDays, Globe2, Star, Users } from "lucide-react";
import { getCurrentUser } from "@/lib/auth";
import { listPublicTrips } from "@/lib/data/group";
import { coverFor } from "@/lib/images";
import { tripCategoryLabel } from "@/lib/group/options";
import { formatDateRange } from "@/lib/format";
import { Photo } from "@/components/media/photo";
import { ButtonLink } from "@/components/ui/button";

/** Real public trips for signed-in visitors. Logged-out visitors get an honest prompt, never sample trips. */
export async function CommunityTrips() {
  const user = await getCurrentUser();
  const trips = user ? (await listPublicTrips({})).trips.slice(0, 3) : [];
  if (!user || trips.length === 0) {
    return (
      <div className="mt-8 flex flex-col items-start gap-4 rounded-[var(--radius-card)] border border-dashed border-ocean-200 bg-ocean-50/50 p-8 sm:flex-row sm:items-center">
        <span className="flex size-12 shrink-0 items-center justify-center rounded-2xl bg-white text-ocean-600 shadow-card">
          <Globe2 className="size-6" />
        </span>
        <div className="flex-1">
          <p className="font-bold text-ink">{user ? "No public trips yet" : "Sign in to see trips from the community"}</p>
          <p className="mt-1 text-sm text-ink-muted">
            {user
              ? "When a Team Leader makes a trip public, it shows up here. Why not lead the first one?"
              : "Public trips list the plan, the dates, the leader and the places left. Members' contact details are never shown."}
          </p>
        </div>
        <ButtonLink href={user ? "/trips/new" : "/signup"}>{user ? "Start a trip" : "Sign up free"}</ButtonLink>
      </div>
    );
  }
  return (
    <ul className="mt-8 grid gap-5 md:grid-cols-3">
      {trips.map((t) => {
        const cover = coverFor({ destination: t.destination, name: t.name, category: t.category, seed: t.id, chosen: t.cover_photo });
        return (
          <li key={t.id}>
            <Link href={`/explore/${t.id}`} className="group block overflow-hidden rounded-[var(--radius-card)] border border-line bg-surface shadow-card card-lift">
              <div className="relative h-44">
                <Photo src={cover.src} alt={cover.exact ? t.destination : ""} sizes="(min-width: 768px) 33vw, 100vw" overlay="bottom" zoom />
                {t.category && <span className="absolute left-3 top-3 rounded-full bg-white/90 px-2.5 py-1 text-xs font-bold text-ink">{tripCategoryLabel(t.category)}</span>}
                <p className="absolute bottom-3 left-4 right-4 truncate text-lg font-bold text-white">{t.name}</p>
              </div>
              <div className="space-y-1.5 p-4 text-sm text-ink-soft">
                <p className="flex items-center gap-1.5">
                  <CalendarDays className="size-4 text-ink-muted" /> {formatDateRange(t.start_date, t.end_date)}
                </p>
                <p className="flex items-center gap-1.5">
                  <Star className="size-4 text-sun-500" /> Led by {t.leader_name}
                </p>
                <p className="flex items-center gap-1.5">
                  <Users className="size-4 text-ink-muted" /> {t.capacity === null ? `${t.member_count} going` : `${t.spots_left} of ${t.capacity} places left`}
                </p>
              </div>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
