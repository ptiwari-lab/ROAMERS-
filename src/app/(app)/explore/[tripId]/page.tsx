import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { AlertTriangle, ArrowLeft, CalendarClock, CalendarDays, ClipboardCheck, Info, MapPin, Star, Users, Wallet } from "lucide-react";
import { requireUser } from "@/lib/auth";
import { getMyJoinRequest, getPublicTrip } from "@/lib/data/group";
import { tripCategoryLabel } from "@/lib/group/options";
import { formatMinor } from "@/lib/expenses/money";
import { formatDate, formatDateRange, tripLengthDays } from "@/lib/format";
import { Card, CardHeader } from "@/components/ui/card";
import { coverFor } from "@/lib/images";
import { Photo } from "@/components/media/photo";
import { PanelSkeleton } from "@/components/ui/panel-skeleton";
import { StatusBadge } from "@/components/group/explore-parts";
import { JoinPublicTrip } from "@/components/group/join-public-trip";

export const metadata: Metadata = { title: "Public trip" };

export default function PublicTripPage({ params }: PageProps<"/explore/[tripId]">) {
  return (
    <div className="space-y-5">
      <Link href="/explore" className="inline-flex items-center gap-1.5 text-sm font-semibold text-ocean-700 hover:underline">
        <ArrowLeft className="size-4" /> All public trips
      </Link>
      <Suspense fallback={<PanelSkeleton rows={2} />}>
        <PublicTrip params={params} />
      </Suspense>
    </div>
  );
}

const SPIRITUAL = new Set(["pilgrimage", "religious_event", "heritage", "cultural"]);

async function PublicTrip({ params }: { params: Promise<{ tripId: string }> }) {
  const { tripId } = await params;
  const user = await requireUser(`/explore/${tripId}`);
  // Only trips explicitly marked public come back; private or unknown IDs → 404.
  const t = await getPublicTrip(tripId);
  if (!t) notFound();
  const mine = t.my_status === "member" ? null : await getMyJoinRequest(t.id, user.id);
  const f = (n: number) => formatMinor(n, t.currency);
  const cover = coverFor({ destination: t.destination, name: t.name, category: t.category, seed: t.id, chosen: t.cover_photo });

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_360px] [&>*]:min-w-0">
      <div className="space-y-6">
        <Card className="overflow-hidden">
          <div className="relative isolate flex min-h-[240px] flex-col justify-end p-6 text-white sm:min-h-[280px]">
            <Photo src={cover.src} alt={cover.exact ? (cover.label ?? "") : ""} sizes="(min-width: 1024px) 700px, 100vw" priority overlay="bottom" className="-z-10" />
            <div className="flex flex-wrap items-center gap-1.5">
              {t.category && <span className="rounded-full bg-white/95 px-2.5 py-1 text-xs font-bold text-ink">{tripCategoryLabel(t.category)}</span>}
              <StatusBadge t={t} />
            </div>
            <h1 className="mt-2 break-words text-3xl font-extrabold tracking-tight [text-shadow:0_1px_12px_rgb(0_0_0/0.25)] sm:text-4xl">{t.name}</h1>
            {cover.exact && (
              <p className="mt-1 flex items-center gap-1 text-xs font-medium text-white/75">
                <MapPin className="size-3" /> Photo: {cover.label}
              </p>
            )}
          </div>
          <div className="p-6">
          <dl className="grid gap-3 text-sm sm:grid-cols-2">
            <Fact icon={MapPin} label="Route" value={`${t.origin} → ${t.destination}`} />
            <Fact icon={CalendarDays} label="Dates" value={`${formatDateRange(t.start_date, t.end_date)} (${tripLengthDays(t.start_date, t.end_date)} days)`} />
            <Fact icon={Star} label="Team Leader" value={t.leader_name} />
            <Fact
              icon={Users}
              label="Places"
              value={t.capacity === null ? `${t.member_count} going · no limit` : `${t.member_count} of ${t.capacity} taken · ${t.spots_left} left`}
            />
            {t.registration_closes_on && <Fact icon={CalendarClock} label="Registration closes" value={formatDate(t.registration_closes_on, { day: "numeric", month: "short", year: "numeric" })} />}
            {(t.budget_total !== null || t.budget_per_person !== null) && (
              <Fact
                icon={Wallet}
                label="Budget"
                value={[t.budget_per_person !== null && `${f(t.budget_per_person)} per person`, t.budget_total !== null && `${f(t.budget_total)} total`].filter(Boolean).join(" · ")}
              />
            )}
          </dl>
          {t.description && <p className="mt-5 whitespace-pre-line break-words text-ink-soft">{t.description}</p>}
          {t.category && SPIRITUAL.has(t.category) && (
            <p className="mt-4 flex gap-2 rounded-xl bg-canvas p-3 text-sm text-ink-soft">
              <Info className="mt-0.5 size-4 shrink-0 text-ink-muted" />
              This trip is labelled &ldquo;{tripCategoryLabel(t.category)}&rdquo; to describe what it involves. Anyone may ask to join; ROAMERS never asks about your religion.
            </p>
          )}
          </div>
        </Card>

        <Card>
          <CardHeader
            title={
              <span className="inline-flex items-center gap-2">
                <ClipboardCheck className="size-5 text-brand-600" /> Before you join
              </span>
            }
            description="Conditions set by the Team Leader. You'll be asked to confirm them."
          />
          <div className="space-y-3 p-5 text-sm sm:p-6">
            {t.min_age === null && !t.requirements ? (
              <p className="text-ink-muted">No special requirements listed.</p>
            ) : (
              <>
                {t.min_age !== null && (
                  <p>
                    <strong className="font-semibold text-ink">Minimum age:</strong> {t.min_age}
                  </p>
                )}
                {t.requirements && <p className="whitespace-pre-line break-words text-ink-soft">{t.requirements}</p>}
              </>
            )}
            <p className="text-ink-muted">{t.join_mode === "open" ? "Open joining: you're in as soon as you confirm." : "Approval required: the Team Leader reviews each request."}</p>
          </div>
        </Card>
      </div>

      <div>
        {!t.registration_open && t.my_status !== "member" ? (
          <Card className="flex gap-2 p-5 text-sm text-ink-soft">
            <AlertTriangle className="size-4 shrink-0 text-amber-600" /> Registration for this trip has closed.
          </Card>
        ) : (
          <JoinPublicTrip
            tripId={t.id}
            status={t.my_status}
            requestId={mine && (mine.status === "pending" || mine.status === "waitlisted") ? mine.id : null}
            decisionNote={mine?.status === "rejected" ? mine.decision_note : null}
            joinMode={t.join_mode}
            full={t.spots_left === 0}
            needsAck={t.min_age !== null || !!t.requirements}
          />
        )}
      </div>
    </div>
  );
}

function Fact({ icon: Icon, label, value }: { icon: typeof MapPin; label: string; value: string }) {
  return (
    <div className="flex gap-2.5">
      <Icon className="mt-0.5 size-4 shrink-0 text-ink-muted" />
      <div>
        <dt className="text-xs text-ink-muted">{label}</dt>
        <dd className="font-semibold text-ink">{value}</dd>
      </div>
    </div>
  );
}
