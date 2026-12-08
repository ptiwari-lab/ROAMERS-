import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { CalendarDays, CheckCircle2, MapPin, SearchX, Users } from "lucide-react";
import { requireUser } from "@/lib/auth";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { formatDateRange } from "@/lib/format";
import { Card } from "@/components/ui/card";
import { JoinForm } from "@/components/trips/join-form";

export const metadata: Metadata = { title: "You're invited" };

export default function JoinWithCodePage({ params }: PageProps<"/join/[code]">) {
  return (
    <div className="mx-auto max-w-md pt-4">
      <Suspense fallback={<Card className="h-80 animate-pulse" />}>
        <Invite params={params} />
      </Suspense>
    </div>
  );
}

async function Invite({ params }: { params: Promise<{ code: string }> }) {
  const { code: raw } = await params;
  const code = decodeURIComponent(raw).toUpperCase().replace(/[^A-Z0-9]/g, "");
  await requireUser(`/join/${code}`);
  const supabase = await createSupabaseServerClient();
  const { data } = code.length === 10 && supabase ? await supabase.rpc("get_invite_preview", { p_code: code }) : { data: null };
  const trip = data?.[0];

  if (!trip) {
    return (
      <Card className="p-6 sm:p-8">
        <span className="flex size-12 items-center justify-center rounded-2xl bg-rose-50 text-rose-600">
          <SearchX className="size-6" />
        </span>
        <h1 className="mt-5 text-2xl font-extrabold tracking-tight text-ink">Invite not found</h1>
        <p className="mt-2 text-ink-soft">
          This invite link is invalid, was replaced by a new one, or the trip has been closed. Ask the trip admin for a fresh link,
          or enter a code below.
        </p>
        <div className="mt-6">
          <JoinForm />
        </div>
      </Card>
    );
  }

  return (
    <Card className="overflow-hidden">
      <div className="h-24 bg-gradient-to-br from-brand-200 via-brand-100 to-amber-100" />
      <div className="p-6 sm:p-8">
        <p className="text-sm font-semibold text-brand-600">You&apos;re invited to join</p>
        <h1 className="mt-1 text-2xl font-extrabold tracking-tight text-ink">{trip.name}</h1>
        <ul className="mt-4 space-y-2 text-sm text-ink-soft">
          <li className="flex items-center gap-2">
            <MapPin className="size-4 text-ink-muted" /> {trip.origin} → {trip.destination}
          </li>
          <li className="flex items-center gap-2">
            <CalendarDays className="size-4 text-ink-muted" /> {formatDateRange(trip.start_date, trip.end_date)}
          </li>
          <li className="flex items-center gap-2">
            <Users className="size-4 text-ink-muted" /> {trip.member_count} {Number(trip.member_count) === 1 ? "member" : "members"}
          </li>
        </ul>
        <div className="mt-6">
          {trip.already_member ? (
            <>
              <p className="mb-4 flex items-center gap-2 text-sm font-medium text-brand-700">
                <CheckCircle2 className="size-4" /> You&apos;re already a member of this trip.
              </p>
              <JoinForm code={code} label="Open trip" />
            </>
          ) : (
            <JoinForm code={code} label="Join this trip" />
          )}
        </div>
        <Link href="/dashboard" className="mt-4 block text-center text-sm font-medium text-ink-muted hover:text-ink">
          Not now
        </Link>
      </div>
    </Card>
  );
}
