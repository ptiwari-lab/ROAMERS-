"use client";

import { useState } from "react";
import { FlaskConical, RotateCcw } from "lucide-react";
import { computePositions, validatePayment, type RecordedSettlement } from "@/lib/settlement/engine";
import type { SettlementApi, SettlementViewData, StatusEventView } from "@/lib/settlement/view";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/field";
import { SettlementBoard } from "./settlement-board";

const wait = () => new Promise((r) => setTimeout(r, 120));

/**
 * The demo trip's settlement, in memory only. Uses the same engine and
 * permission rules as the database; nothing is saved and a refresh resets it.
 */
export function DemoSettlementBoard({ initial }: { initial: SettlementViewData }) {
  const [settlements, setSettlements] = useState<RecordedSettlement[]>([]);
  const [events, setEvents] = useState<StatusEventView[]>([]);
  const [status, setStatus] = useState<"active" | "closed">(initial.status);
  const [actingAs, setActingAs] = useState(initial.me);
  const [seq, setSeq] = useState(1);

  const actor = initial.people.find((p) => p.userId === actingAs)!;
  const data: SettlementViewData = {
    ...initial,
    settlements,
    events,
    status,
    me: actingAs,
    isAdmin: actor.isAdmin,
    people: initial.people.map((p) => ({ ...p, isYou: p.userId === actingAs })),
  };
  const now = () => new Date().toISOString();
  const nextId = (prefix: string) => {
    setSeq((n) => n + 1);
    return `${prefix}-${seq}`;
  };

  const api: SettlementApi = {
    async record(from, to, amountMinor) {
      await wait();
      if (!(actor.isAdmin || to === actingAs)) return { ok: false, error: "Only a trip admin or the person receiving the money can mark a payment as settled." };
      const positions = computePositions(
        initial.people.map((p) => p.userId),
        initial.expenses,
        settlements,
      );
      const v = validatePayment(positions, from, to, amountMinor);
      if (!v.ok) return v;
      const s: RecordedSettlement = {
        id: nextId("demo-pay"), from, to, amountMinor, status: "settled", settledAt: now(), recordedBy: actingAs,
        voidedAt: null, voidedBy: null, voidReason: null,
      };
      setSettlements((cur) => [...cur, s]);
      return { ok: true };
    },
    async voidPayment(id, reason) {
      await wait();
      if (!actor.isAdmin) return { ok: false, error: "Only trip admins can undo a recorded payment." };
      setSettlements((cur) =>
        cur.map((s) => (s.id === id && s.status === "settled" ? { ...s, status: "voided", voidedAt: now(), voidedBy: actingAs, voidReason: reason.trim() || null } : s)),
      );
      return { ok: true };
    },
    async close(note) {
      await wait();
      if (!actor.isAdmin) return { ok: false, error: "Only trip admins can close a trip." };
      if (status === "closed") return { ok: false, error: "This trip is already closed." };
      setStatus("closed");
      setEvents((cur) => [...cur, { id: nextId("demo-ev"), action: "closed", actor: actingAs, reason: note.trim() || null, createdAt: now() }]);
      return { ok: true };
    },
    async reopen(reason) {
      await wait();
      if (!actor.isAdmin) return { ok: false, error: "Only trip admins can reopen a trip." };
      if (reason.trim().length < 3) return { ok: false, error: "Give a short reason for reopening." };
      setStatus("active");
      setEvents((cur) => [...cur, { id: nextId("demo-ev"), action: "reopened", actor: actingAs, reason: reason.trim(), createdAt: now() }]);
      return { ok: true };
    },
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 rounded-2xl border border-violet-200 bg-violet-50/70 p-4 text-sm text-violet-950 sm:flex-row sm:items-center">
        <FlaskConical className="hidden size-5 shrink-0 text-violet-600 sm:block" />
        <p className="flex-1">
          <span className="font-semibold">Try it. Changes here are not saved.</span> Mark payments as settled, undo them, or close and reopen the trip.
          Only admins (Aman) and the person receiving the money can mark a payment as settled.
        </p>
        <div className="flex items-center gap-2">
          <label htmlFor="demo-actor" className="whitespace-nowrap font-semibold">
            Acting as
          </label>
          <Select id="demo-actor" value={actingAs} onChange={(e) => setActingAs(e.target.value)} className="w-auto py-1.5 text-sm">
            {initial.people.map((p) => (
              <option key={p.userId} value={p.userId}>
                {p.name}
                {p.isAdmin ? " (admin)" : ""}
              </option>
            ))}
          </Select>
          <Button
            variant="secondary"
            size="sm"
            onClick={() => {
              setSettlements([]);
              setEvents([]);
              setStatus(initial.status);
            }}
          >
            <RotateCcw className="size-3.5" /> Reset
          </Button>
        </div>
      </div>
      <SettlementBoard data={data} api={api} />
    </div>
  );
}
