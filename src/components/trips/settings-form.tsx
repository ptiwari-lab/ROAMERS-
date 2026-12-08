"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { AlertTriangle, CheckCircle2, Loader2, LogOut } from "lucide-react";
import type { TripRow } from "@/lib/supabase/database.types";
import type { CurrencyCode } from "@/lib/types";
import { CURRENCIES } from "@/lib/format";
import { leaveTrip, updateTripSettings } from "@/lib/actions/trips";
import { Card, CardHeader } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Field, Input, Select } from "@/components/ui/field";

const TIME_ZONES = [
  "Asia/Kolkata", "Asia/Kathmandu", "Asia/Colombo", "Asia/Dubai", "Asia/Singapore", "Asia/Bangkok", "Asia/Tokyo",
  "Europe/London", "Europe/Paris", "America/New_York", "America/Los_Angeles", "Australia/Sydney", "UTC",
];

export function SettingsForm({ trip }: { trip: TripRow }) {
  const [v, setV] = useState({
    name: trip.name,
    origin: trip.origin,
    destination: trip.destination,
    startDate: trip.start_date,
    endDate: trip.end_date,
    currency: trip.base_currency as CurrencyCode,
    // Undefined until the expenses migration (0005) adds trips.time_zone.
    timeZone: trip.time_zone as string | undefined,
  });
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, startTransition] = useTransition();
  const set = <K extends keyof typeof v>(k: K, val: (typeof v)[K]) => {
    setV((s) => ({ ...s, [k]: val }));
    setMsg(null);
  };

  return (
    <Card>
      <CardHeader title="Trip details" description="Only admins can change these." />
      <form
        className="space-y-5 p-5 sm:p-6"
        onSubmit={(e) => {
          e.preventDefault();
          startTransition(async () => {
            const res = await updateTripSettings(trip.id, v);
            setMsg(res.ok ? { ok: true, text: "Saved." } : { ok: false, text: res.error });
          });
        }}
      >
        <Field label="Trip name" htmlFor="s-name">
          <Input id="s-name" value={v.name} onChange={(e) => set("name", e.target.value)} maxLength={120} required />
        </Field>
        <div className="grid gap-5 sm:grid-cols-2">
          <Field label="Origin" htmlFor="s-origin">
            <Input id="s-origin" value={v.origin} onChange={(e) => set("origin", e.target.value)} required />
          </Field>
          <Field label="Destination" htmlFor="s-dest">
            <Input id="s-dest" value={v.destination} onChange={(e) => set("destination", e.target.value)} required />
          </Field>
          <Field label="Start date" htmlFor="s-start">
            <Input id="s-start" type="date" value={v.startDate} onChange={(e) => set("startDate", e.target.value)} required />
          </Field>
          <Field label="End date" htmlFor="s-end">
            <Input id="s-end" type="date" min={v.startDate} value={v.endDate} onChange={(e) => set("endDate", e.target.value)} required />
          </Field>
          <Field label="Currency" htmlFor="s-cur">
            <Select id="s-cur" value={v.currency} onChange={(e) => set("currency", e.target.value as CurrencyCode)}>
              {CURRENCIES.map((c) => (
                <option key={c.code} value={c.code}>
                  {c.code} — {c.label}
                </option>
              ))}
            </Select>
          </Field>
          {v.timeZone !== undefined && (
            <Field label="Time zone" htmlFor="s-tz" hint="Expense dates and times are in this zone, and compared with when people joined or left.">
              <Select id="s-tz" value={v.timeZone} onChange={(e) => set("timeZone", e.target.value)}>
                {[...new Set([v.timeZone, ...TIME_ZONES])].map((z) => (
                  <option key={z} value={z}>
                    {z.replaceAll("_", " ")}
                  </option>
                ))}
              </Select>
            </Field>
          )}
          <div className="sm:col-span-2 rounded-xl border border-line bg-canvas px-4 py-3 text-sm text-ink-soft">
            This trip is <span className="font-semibold text-ink">{trip.status === "closed" ? "closed" : "open"}</span>.{" "}
            {trip.status === "closed" ? "Reopen it" : "Close it once everyone is back"} on the{" "}
            <Link href={`/trips/${trip.id}/settlement`} className="font-semibold text-ocean-700 hover:underline">
              Settlement page
            </Link>
            , where the final balances are shown and every close/reopen is recorded.
          </div>
        </div>
        <div className="flex items-center justify-end gap-3 border-t border-line pt-5">
          {msg && (
            <p className={`flex items-center gap-1.5 text-sm ${msg.ok ? "text-brand-700" : "text-rose-600"}`}>
              {msg.ok ? <CheckCircle2 className="size-4" /> : <AlertTriangle className="size-4" />} {msg.text}
            </p>
          )}
          <Button type="submit" disabled={pending}>
            {pending && <Loader2 className="size-4 animate-spin" />} Save changes
          </Button>
        </div>
      </form>
    </Card>
  );
}

export function LeaveTripCard({ tripId, isOnlyAdmin }: { tripId: string; isOnlyAdmin: boolean }) {
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  return (
    <Card className="border-rose-200">
      <CardHeader title="Leave trip" description="You'll lose access to this trip. Your join and leave times stay on record." />
      <div className="flex flex-wrap items-center gap-3 p-5 sm:p-6">
        <Button
          variant="secondary"
          className="border-rose-200 text-rose-700 hover:border-rose-300 hover:bg-rose-50"
          disabled={pending || isOnlyAdmin}
          onClick={() => {
            if (!confirm("Leave this trip?")) return;
            setError(null);
            startTransition(async () => {
              const res = await leaveTrip(tripId);
              if (res && !res.ok) setError(res.error);
            });
          }}
        >
          <LogOut className="size-4" /> Leave trip
        </Button>
        {isOnlyAdmin && <p className="text-sm text-ink-muted">You&apos;re the only admin. Make someone else an admin first.</p>}
        {error && <p className="text-sm text-rose-600">{error}</p>}
      </div>
    </Card>
  );
}
