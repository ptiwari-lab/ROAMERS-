"use client";

import { useState, useTransition } from "react";
import { AlertTriangle, Check, CheckCircle2, Crown, Globe2, History, Loader2, Lock, Megaphone, PiggyBank, UserCheck, UserX } from "lucide-react";
import type { JoinMode, TripCategory, TripRow, TripVisibility } from "@/lib/supabase/database.types";
import type { JoinRequestView, TripGroupData } from "@/lib/data/group";
import type { BudgetSummary } from "@/lib/group/budget";
import { TRIP_CATEGORIES } from "@/lib/group/options";
import { minorDigits, minorToInput, parseAmountToMinor } from "@/lib/expenses/engine";
import { formatMinor } from "@/lib/expenses/money";
import { decideJoinRequest, postAnnouncement, setTripBudget, transferLeadership, updateTripSharing } from "@/lib/actions/group";
import { cn } from "@/lib/format";
import { Card, CardHeader } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Field, Input, Select } from "@/components/ui/field";
import { LocalTime } from "@/components/ui/local-time";

const textarea =
  "block w-full rounded-xl border border-line bg-surface px-3.5 py-2.5 text-[15px] text-ink shadow-sm placeholder:text-ink-muted/70 focus:border-ocean-500 focus:outline-none focus:ring-4 focus:ring-ocean-100";

function Msg({ msg }: { msg: { ok: boolean; text: string } | null }) {
  if (!msg) return null;
  return (
    <p role={msg.ok ? "status" : "alert"} className={cn("inline-flex items-center gap-1.5 text-sm font-medium", msg.ok ? "text-brand-700" : "text-rose-700")}>
      {msg.ok ? <CheckCircle2 className="size-4" /> : <AlertTriangle className="size-4" />} {msg.text}
    </p>
  );
}

// ---------- Sharing & joining ---------------------------------------------------------
export function SharingForm({ trip }: { trip: TripRow }) {
  const [v, setV] = useState({
    visibility: trip.visibility as TripVisibility,
    joinMode: trip.join_mode as JoinMode,
    capacity: trip.capacity?.toString() ?? "",
    registrationClosesOn: trip.registration_closes_on ?? "",
    description: trip.description ?? "",
    category: (trip.category ?? "") as TripCategory | "",
    minAge: trip.min_age?.toString() ?? "",
    requirements: trip.requirements ?? "",
    showBudget: trip.show_budget,
  });
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();
  const set = <K extends keyof typeof v>(k: K, val: (typeof v)[K]) => {
    setV((s) => ({ ...s, [k]: val }));
    setMsg(null);
  };
  const pub = v.visibility === "public";

  return (
    <Card>
      <CardHeader title="Visibility & joining" description="Private trips are invite-only and never listed. Public trips appear on Explore." />
      <form
        className="space-y-5 p-5 sm:p-6"
        onSubmit={(e) => {
          e.preventDefault();
          start(async () => {
            const res = await updateTripSharing(trip.id, {
              visibility: v.visibility,
              joinMode: v.joinMode,
              capacity: v.capacity ? Number(v.capacity) : null,
              registrationClosesOn: v.registrationClosesOn || null,
              description: v.description,
              category: v.category || null,
              minAge: v.minAge ? Number(v.minAge) : null,
              requirements: v.requirements,
              showBudget: v.showBudget,
            });
            setMsg(res.ok ? { ok: true, text: "Saved." } : { ok: false, text: res.error });
          });
        }}
      >
        <fieldset>
          <legend className="text-sm font-semibold text-ink">Who can see this trip?</legend>
          <div className="mt-1.5 grid gap-2 sm:grid-cols-2">
            {(
              [
                ["private", Lock, "Private", "Only members. People join with your invite link or code."],
                ["public", Globe2, "Public", "Listed on Explore. Shows trip details and the leader's name, never emails or the member list."],
              ] as const
            ).map(([val, Icon, label, sub]) => (
              <label key={val} className={cn("cursor-pointer rounded-xl border p-3", v.visibility === val ? "border-brand-500 bg-brand-50" : "border-line")}>
                <input type="radio" name="visibility" className="sr-only" checked={v.visibility === val} onChange={() => set("visibility", val)} />
                <span className="flex items-center gap-1.5 text-sm font-semibold text-ink">
                  <Icon className="size-4" /> {label}
                </span>
                <span className="mt-0.5 block text-xs text-ink-muted">{sub}</span>
              </label>
            ))}
          </div>
        </fieldset>

        {pub && (
          <>
            <fieldset>
              <legend className="text-sm font-semibold text-ink">How do people join from Explore?</legend>
              <div className="mt-1.5 grid gap-2 sm:grid-cols-2">
                {(
                  [
                    ["approval", "Approval required", "People send a request; you approve or reject it."],
                    ["open", "Open joining", "Anyone signed in who accepts the requirements joins straight away."],
                  ] as const
                ).map(([val, label, sub]) => (
                  <label key={val} className={cn("cursor-pointer rounded-xl border p-3", v.joinMode === val ? "border-brand-500 bg-brand-50" : "border-line")}>
                    <input type="radio" name="joinMode" className="sr-only" checked={v.joinMode === val} onChange={() => set("joinMode", val)} />
                    <span className="block text-sm font-semibold text-ink">{label}</span>
                    <span className="mt-0.5 block text-xs text-ink-muted">{sub}</span>
                  </label>
                ))}
              </div>
            </fieldset>
            <Field label="Description" htmlFor="sh-desc" hint="What the trip is about, the plan, the pace. For pilgrimages or religious events, explain the nature of the event so people can decide for themselves.">
              <textarea id="sh-desc" className={textarea} rows={3} maxLength={2000} value={v.description} onChange={(e) => set("description", e.target.value)} />
            </Field>
            <div className="grid gap-5 sm:grid-cols-2">
              <Field label="Trip category" htmlFor="sh-cat">
                <Select id="sh-cat" value={v.category} onChange={(e) => set("category", e.target.value as TripCategory | "")}>
                  <option value="">Choose…</option>
                  {TRIP_CATEGORIES.map((c) => (
                    <option key={c.value} value={c.value}>
                      {c.label}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Maximum participants" htmlFor="sh-cap" hint="Including current members. Leave empty for no limit. When full, new requests join a waitlist.">
                <Input id="sh-cap" type="number" min={1} max={500} value={v.capacity} onChange={(e) => set("capacity", e.target.value)} />
              </Field>
              <Field label="Registration closes on" htmlFor="sh-close" hint="Optional. Nobody can join after this date.">
                <Input id="sh-close" type="date" value={v.registrationClosesOn} onChange={(e) => set("registrationClosesOn", e.target.value)} />
              </Field>
              <Field label="Minimum age" htmlFor="sh-age" hint="Optional, where appropriate for the activity.">
                <Input id="sh-age" type="number" min={1} max={100} value={v.minAge} onChange={(e) => set("minAge", e.target.value)} />
              </Field>
            </div>
            <Field
              label="Participation requirements"
              htmlFor="sh-req"
              hint="Fitness or experience, equipment to bring, documents, preparation. People must confirm they've read these before joining. Don't use this to exclude anyone by religion or other personal identity."
            >
              <textarea id="sh-req" className={textarea} rows={3} maxLength={2000} value={v.requirements} onChange={(e) => set("requirements", e.target.value)} placeholder="e.g. Able to walk 10 km a day on uneven ground. Bring a rain jacket." />
            </Field>
            <label className="flex items-start gap-2 text-sm">
              <input type="checkbox" className="mt-0.5 size-4 accent-coral-600" checked={v.showBudget} onChange={(e) => set("showBudget", e.target.checked)} />
              <span>
                Show the trip budget on Explore <span className="text-ink-muted">(the total and per-person budget only, never what anyone has spent)</span>
              </span>
            </label>
          </>
        )}
        <div className="flex flex-wrap items-center gap-3">
          <Button type="submit" disabled={pending}>
            {pending && <Loader2 className="size-4 animate-spin" />} Save visibility
          </Button>
          <Msg msg={msg} />
        </div>
      </form>
    </Card>
  );
}

// ---------- Budget -------------------------------------------------------------------------
export function BudgetForm({ trip, history, names, isLeader }: { trip: TripRow; history: TripGroupData["budgetHistory"]; names: Record<string, string>; isLeader: boolean }) {
  const digits = minorDigits(trip.base_currency);
  const [total, setTotal] = useState(trip.budget_total ? minorToInput(Number(trip.budget_total), digits) : "");
  const [per, setPer] = useState(trip.budget_per_person ? minorToInput(Number(trip.budget_per_person), digits) : "");
  const [note, setNote] = useState("");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();
  const fmt = (n: number | null) => (n === null ? "none" : formatMinor(n, trip.base_currency));

  return (
    <Card>
      <CardHeader title="Trip budget" description={isLeader ? "Optional. Alerts go to you and admins at 75%, 90% and 100% used." : "Only the Team Leader can change the budget."} />
      {isLeader && (
        <form
          className="space-y-4 p-5 sm:p-6"
          onSubmit={(e) => {
            e.preventDefault();
            const t = total.trim() ? parseAmountToMinor(total, digits) : null;
            const pp = per.trim() ? parseAmountToMinor(per, digits) : null;
            if ((t && !t.ok) || (pp && !pp.ok)) return setMsg({ ok: false, text: "Enter amounts like 25000 or 25,000.50." });
            start(async () => {
              const res = await setTripBudget(trip.id, t?.ok ? t.value : null, pp?.ok ? pp.value : null, note);
              setMsg(res.ok ? { ok: true, text: "Budget saved." } : { ok: false, text: res.error });
              if (res.ok) setNote("");
            });
          }}
        >
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label={`Total trip budget (${trip.base_currency})`} htmlFor="b-total" hint="Leave empty for no budget.">
              <Input id="b-total" inputMode="decimal" value={total} onChange={(e) => setTotal(e.target.value)} placeholder="e.g. 60000" />
            </Field>
            <Field label={`Per person (${trip.base_currency}, optional)`} htmlFor="b-per">
              <Input id="b-per" inputMode="decimal" value={per} onChange={(e) => setPer(e.target.value)} placeholder="e.g. 15000" />
            </Field>
          </div>
          <Field label="Reason for change (optional)" htmlFor="b-note">
            <Input id="b-note" value={note} maxLength={300} onChange={(e) => setNote(e.target.value)} />
          </Field>
          <div className="flex flex-wrap items-center gap-3">
            <Button type="submit" disabled={pending}>
              {pending && <Loader2 className="size-4 animate-spin" />} Save budget
            </Button>
            <Msg msg={msg} />
          </div>
        </form>
      )}
      {history.length > 0 && (
        <div className="border-t border-line px-5 py-4 sm:px-6">
          <h4 className="flex items-center gap-1.5 text-sm font-semibold text-ink">
            <History className="size-4" /> Budget history
          </h4>
          <ul className="mt-2 space-y-1.5 text-sm text-ink-soft">
            {history.map((h) => (
              <li key={h.id}>
                <LocalTime iso={h.createdAt} format="date" />: {names[h.changedBy] ?? "Someone"} changed the total {fmt(h.oldTotal)} → <strong>{fmt(h.newTotal)}</strong>
                {(h.oldPerPerson !== null || h.newPerPerson !== null) && <> · per person {fmt(h.oldPerPerson)} → {fmt(h.newPerPerson)}</>}
                {h.note && <span className="text-ink-muted"> · &ldquo;{h.note}&rdquo;</span>}
              </li>
            ))}
          </ul>
        </div>
      )}
    </Card>
  );
}

/** Budget overview: total, paid, committed, remaining, % used, planned separately, alert. */
export function BudgetCard({ budget, currency, perPerson, activeCount }: { budget: BudgetSummary; currency: string; perPerson: number | null; activeCount: number }) {
  const f = (n: number) => formatMinor(n, currency);
  const pct = Math.min(budget.percentUsed, 100);
  const paidPct = Math.min((budget.actualPaid * 100) / budget.total, 100);
  const tone = budget.alertLevel === 100 ? "rose" : budget.alertLevel >= 75 ? "amber" : "brand";
  return (
    <Card>
      <CardHeader
        title={
          <span className="inline-flex items-center gap-2">
            <PiggyBank className="size-5 text-brand-600" /> Budget
          </span>
        }
        description={`${f(budget.total)} total${perPerson ? ` · ${f(perPerson)} per person` : ""}`}
        action={
          budget.alertLevel > 0 ? (
            <Badge tone="amber" className={cn(budget.alertLevel === 100 && "bg-rose-50 text-rose-800 ring-rose-200")}>
              <AlertTriangle className="size-3" /> {budget.alertLevel === 100 ? "Over budget" : `${budget.alertLevel}% used`}
            </Badge>
          ) : undefined
        }
      />
      <div className="space-y-4 p-5 sm:p-6">
        <div>
          <div className="flex items-baseline justify-between gap-2 text-sm">
            <span className="font-semibold text-ink">{budget.percentUsed}% used</span>
            <span className={cn("font-semibold tabular-nums", budget.remaining < 0 ? "text-rose-700" : "text-ink")}>
              {budget.remaining < 0 ? `${f(-budget.remaining)} over` : `${f(budget.remaining)} left`}
            </span>
          </div>
          <div
            className="mt-2 flex h-3 gap-0.5 overflow-hidden rounded-full bg-line/60"
            role="meter"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={pct}
            aria-label="Budget used"
          >
            <div className={cn("h-full rounded-l-full", tone === "rose" ? "bg-rose-500" : tone === "amber" ? "bg-amber-500" : "bg-brand-600")} style={{ width: `${paidPct}%` }} />
            {budget.committed > 0 && <div className="h-full bg-amber-300" style={{ width: `${Math.max(pct - paidPct, 0)}%` }} />}
          </div>
        </div>
        <dl className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
          {(
            [
              ["Paid so far", budget.actualPaid, "Every paid expense"],
              ["Committed, unpaid", budget.committed, "Confirmed requests not paid yet"],
              ["Remaining", budget.remaining, "Budget − paid − committed"],
              ["Planned (separate)", budget.planned, "Ordinary planned expenses; not counted"],
            ] as const
          ).map(([label, n, hint]) => (
            <div key={label} className="rounded-xl bg-canvas p-3" title={hint}>
              <dt className="text-xs text-ink-muted">{label}</dt>
              <dd className={cn("mt-0.5 font-semibold tabular-nums", label === "Remaining" && n < 0 ? "text-rose-700" : "text-ink")}>{f(n)}</dd>
            </div>
          ))}
        </dl>
        {perPerson && activeCount > 0 && (
          <p className="text-xs text-ink-muted">
            Per-person guide: {f(perPerson)} × {activeCount} active members = {f(perPerson * activeCount)}.
          </p>
        )}
      </div>
    </Card>
  );
}

// ---------- Team Leader ----------------------------------------------------------------------
export function LeaderCard({
  tripId,
  leaderId,
  canTransfer,
  members,
  history,
  names,
}: {
  tripId: string;
  leaderId: string | null;
  canTransfer: boolean;
  members: { userId: string; name: string; isYou: boolean }[];
  history: TripGroupData["leadership"];
  names: Record<string, string>;
}) {
  const [to, setTo] = useState("");
  const [note, setNote] = useState("");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();
  const leader = members.find((m) => m.userId === leaderId);
  const candidates = members.filter((m) => m.userId !== leaderId);

  return (
    <Card>
      <CardHeader
        title={
          <span className="inline-flex items-center gap-2">
            <Crown className="size-5 text-amber-500" /> Team Leader
          </span>
        }
        description="Manages trip expenses, compulsory/optional requests, the budget and joining. Separate from the admin role."
      />
      <div className="space-y-4 p-5 sm:p-6">
        <p className="text-sm">
          {leader ? (
            <>
              <strong className="font-semibold text-ink">{leader.name}</strong>
              {leader.isYou && " (you)"} is the Team Leader.
            </>
          ) : (
            <span className="text-amber-800">The Team Leader has left the trip. An admin can choose a new one below.</span>
          )}
        </p>
        {canTransfer && candidates.length > 0 && (
          <form
            className="flex flex-col gap-3"
            onSubmit={(e) => {
              e.preventDefault();
              const name = candidates.find((c) => c.userId === to)?.name;
              if (!to || !window.confirm(`Make ${name} the Team Leader? ${leader?.isYou ? "You'll lose Team Leader permissions (your admin role, if any, stays)." : ""}`)) return;
              start(async () => {
                const res = await transferLeadership(tripId, to, note);
                setMsg(res.ok ? { ok: true, text: "Leadership transferred." } : { ok: false, text: res.error });
                if (res.ok) {
                  setTo("");
                  setNote("");
                }
              });
            }}
          >
            <Field label="Hand leadership to" htmlFor="l-to" className="flex-1">
              <Select id="l-to" value={to} onChange={(e) => setTo(e.target.value)} required>
                <option value="">Choose an active member…</option>
                {candidates.map((c) => (
                  <option key={c.userId} value={c.userId}>
                    {c.name}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Note (optional)" htmlFor="l-note" className="flex-1">
              <Input id="l-note" value={note} maxLength={300} onChange={(e) => setNote(e.target.value)} />
            </Field>
            <Button type="submit" disabled={pending || !to} className="self-start">
              {pending && <Loader2 className="size-4 animate-spin" />} Transfer
            </Button>
          </form>
        )}
        {canTransfer && candidates.length === 0 && <p className="text-sm text-ink-muted">Invite someone first. Leadership can only go to an active member.</p>}
        <Msg msg={msg} />
        {history.length > 0 && (
          <div>
            <h4 className="flex items-center gap-1.5 text-sm font-semibold text-ink">
              <History className="size-4" /> Leadership history
            </h4>
            <ul className="mt-2 space-y-1 text-sm text-ink-soft">
              {history.map((h) => (
                <li key={h.id}>
                  <LocalTime iso={h.createdAt} format="date" />: {h.fromUser ? names[h.fromUser] ?? "Someone" : "—"} → <strong>{names[h.toUser] ?? "Someone"}</strong>
                  {h.changedBy !== h.fromUser && <span className="text-ink-muted"> (by {names[h.changedBy] ?? "an admin"})</span>}
                  {h.note && <span className="text-ink-muted"> · &ldquo;{h.note}&rdquo;</span>}
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </Card>
  );
}

// ---------- Join requests ---------------------------------------------------------------------
export function JoinRequestsCard({ requests, capacity, activeCount }: { requests: JoinRequestView[]; capacity: number | null; activeCount: number }) {
  const open = requests.filter((r) => r.status === "pending" || r.status === "waitlisted");
  const decided = requests.filter((r) => r.status === "approved" || r.status === "rejected").slice(-10).reverse();
  const full = capacity !== null && activeCount >= capacity;
  return (
    <Card>
      <CardHeader
        title={`Join requests (${open.length})`}
        description={capacity ? `${activeCount} of ${capacity} places taken${full ? ": full. Approving needs a free place." : "."}` : "From the public Explore page."}
      />
      <div className="p-3 sm:p-4">
        {open.length === 0 ? (
          <p className="px-2 py-2 text-sm text-ink-muted">No open requests.</p>
        ) : (
          <ul className="space-y-2">
            {open.map((r) => (
              <JoinRequestRow key={r.id} r={r} full={full} />
            ))}
          </ul>
        )}
        {decided.length > 0 && (
          <details className="mt-3 px-2 text-sm text-ink-soft">
            <summary className="cursor-pointer font-medium">Recently decided</summary>
            <ul className="mt-1.5 space-y-1">
              {decided.map((r) => (
                <li key={r.id}>
                  {r.name}: <span className={r.status === "approved" ? "text-brand-700" : "text-rose-700"}>{r.status}</span>
                </li>
              ))}
            </ul>
          </details>
        )}
      </div>
    </Card>
  );
}

function JoinRequestRow({ r, full }: { r: JoinRequestView; full: boolean }) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const decide = (approve: boolean) => {
    const note = approve ? "" : window.prompt(`Decline ${r.name}'s request? Optional note to them:`);
    if (note === null) return;
    start(async () => {
      const res = await decideJoinRequest(r.id, approve, note);
      if (!res.ok) setError(res.error);
    });
  };
  return (
    <li className="rounded-xl border border-line p-3">
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-semibold text-ink">{r.name}</span>
        <Badge tone={r.status === "waitlisted" ? "amber" : "neutral"}>{r.status}</Badge>
        {r.acknowledged && (
          <span className="inline-flex items-center gap-1 text-xs text-brand-700">
            <Check className="size-3" /> accepted the requirements
          </span>
        )}
        <span className="ml-auto text-xs text-ink-muted">
          <LocalTime iso={r.createdAt} />
        </span>
      </div>
      {r.message && <p className="mt-1.5 break-words text-sm text-ink-soft">&ldquo;{r.message}&rdquo;</p>}
      <div className="mt-2 flex gap-2">
        <Button size="sm" disabled={pending || full} onClick={() => decide(true)} title={full ? "The trip is full" : undefined}>
          {pending ? <Loader2 className="size-4 animate-spin" /> : <UserCheck className="size-4" />} Approve
        </Button>
        <Button size="sm" variant="secondary" disabled={pending} onClick={() => decide(false)}>
          <UserX className="size-4" /> Decline
        </Button>
      </div>
      {error && (
        <p className="mt-1.5 text-sm text-rose-700" role="alert">
          {error}
        </p>
      )}
    </li>
  );
}

// ---------- Announcements --------------------------------------------------------------------
export function AnnouncementsCard({
  tripId,
  canPost,
  items,
  names,
}: {
  tripId: string;
  canPost: boolean;
  items: TripGroupData["announcements"];
  names: Record<string, string>;
}) {
  const [body, setBody] = useState("");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();
  if (!canPost && items.length === 0) return null;
  return (
    <Card>
      <CardHeader
        title={
          <span className="inline-flex items-center gap-2">
            <Megaphone className="size-5 text-brand-600" /> Announcements
          </span>
        }
        description={canPost ? "Every member gets a notification." : "From the Team Leader and admins."}
      />
      <div className="space-y-4 p-5 sm:p-6">
        {canPost && (
          <form
            className="space-y-2"
            onSubmit={(e) => {
              e.preventDefault();
              start(async () => {
                const res = await postAnnouncement(tripId, body);
                setMsg(res.ok ? { ok: true, text: "Posted." } : { ok: false, text: res.error });
                if (res.ok) setBody("");
              });
            }}
          >
            <label htmlFor="ann-body" className="sr-only">
              Announcement
            </label>
            <textarea id="ann-body" className={textarea} rows={2} maxLength={1000} value={body} onChange={(e) => setBody(e.target.value)} placeholder="e.g. Meet at the station at 6:30 AM" />
            <div className="flex flex-wrap items-center gap-3">
              <Button type="submit" size="sm" disabled={pending || !body.trim()}>
                {pending && <Loader2 className="size-4 animate-spin" />} Post announcement
              </Button>
              <Msg msg={msg} />
            </div>
          </form>
        )}
        {items.length > 0 && (
          <ul className="space-y-3">
            {items.slice(0, 10).map((a) => (
              <li key={a.id} className="rounded-xl bg-canvas p-3">
                <p className="whitespace-pre-line break-words text-sm text-ink">{a.body}</p>
                <p className="mt-1 text-xs text-ink-muted">
                  {names[a.author] ?? "Someone"} · <LocalTime iso={a.createdAt} />
                </p>
              </li>
            ))}
          </ul>
        )}
      </div>
    </Card>
  );
}
