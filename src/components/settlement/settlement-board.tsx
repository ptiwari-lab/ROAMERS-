"use client";

import { useState, useTransition, type ReactNode } from "react";
import {
  AlertTriangle,
  ArrowRight,
  CalendarClock,
  CheckCircle2,
  History,
  Loader2,
  Lock,
  LockOpen,
  PartyPopper,
  Receipt,
  Undo2,
  Users,
  Wallet,
} from "lucide-react";
import { computeView, personLookup, type SettlementApi, type SettlementApiResult, type SettlementViewData } from "@/lib/settlement/view";
import type { Transfer } from "@/lib/settlement/engine";
import { formatMinor } from "@/lib/expenses/money";
import { formatInstant } from "@/lib/expenses/dates";
import { Card, CardHeader } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/field";
import { Modal } from "@/components/ui/modal";
import { cn } from "@/lib/format";
import { PersonAvatar } from "@/components/expenses/person-chip";
import { BalanceError, MemberBreakdownTable, SignedAmount, StatePill, Tile } from "./balance-parts";

type Dialog =
  | { type: "record"; t: Transfer }
  | { type: "void"; id: string; label: string }
  | { type: "close" }
  | { type: "reopen" };

const newRequestId = () =>
  typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : "10000000-1000-4000-8000-100000000000".replace(/[018]/g, (c) => (Number(c) ^ (Math.random() * 16) >> (Number(c) / 4)).toString(16));

export function SettlementBoard({ data, api }: { data: SettlementViewData; api: SettlementApi }) {
  const [dialog, setDialog] = useState<Dialog | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [dialogError, setDialogError] = useState<string | null>(null);
  const [text, setText] = useState("");
  const [, startTransition] = useTransition();

  const plan = computeView(data);
  const person = personLookup(data.people);
  const closed = data.status === "closed";
  const fmt = (m: number) => formatMinor(m, data.currency);
  const when = (iso: string) => formatInstant(iso, data.timeZone);

  const open = (d: Dialog) => {
    setDialogError(null);
    setText("");
    setDialog(d);
  };
  const run = (fn: () => Promise<SettlementApiResult>) => {
    setBusy(true);
    setDialogError(null);
    setError(null);
    startTransition(async () => {
      let res: SettlementApiResult;
      try {
        res = await fn();
      } catch {
        res = { ok: false, error: "Couldn't reach the server. Check your connection and try again." };
      }
      startTransition(() => {
        if (res.ok) setDialog(null);
        else setDialogError(res.error);
        setBusy(false);
      });
    });
  };

  if (!plan.ok) return <BalanceError message={plan.error} />;
  const { positions, totals, transfers } = plan.value;
  const settledPayments = data.settlements.filter((s) => s.status === "settled");
  const progressBase = totals.settledMinor + totals.outstandingMinor;
  const pct = progressBase === 0 ? 100 : Math.floor((totals.settledMinor * 100) / progressBase);
  const canRecord = (t: Transfer) => data.isAdmin || t.to === data.me;
  const planned = data.expenses.filter((e) => e.status === "planned");
  const lastClose = [...data.events].reverse().find((e) => e.action === "closed");
  const nm = (id: string) => (person(id).isYou ? "You" : person(id).name);

  return (
    <div className="space-y-6">
      {closed && (
        <div className="flex flex-col gap-3 rounded-2xl border border-ink/15 bg-ink px-5 py-4 text-white sm:flex-row sm:items-center">
          <Lock className="hidden size-5 shrink-0 sm:block" />
          <div className="flex-1 text-sm">
            <p className="font-semibold">This trip is closed. Below is the final settlement.</p>
            <p className="text-white/70">
              {lastClose ? `Closed by ${person(lastClose.actor).name} on ${when(lastClose.createdAt)}. ` : ""}
              Expenses and the itinerary are read-only; payments can still be marked as settled.
            </p>
          </div>
          {data.isAdmin && (
            <Button variant="secondary" size="sm" onClick={() => open({ type: "reopen" })}>
              <LockOpen className="size-4" /> Reopen trip
            </Button>
          )}
        </div>
      )}

      {error && (
        <div role="alert" className="flex gap-2.5 rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-900">
          <AlertTriangle className="mt-0.5 size-4 shrink-0" /> {error}
        </div>
      )}

      {/* A. Summary */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4 [&>*]:min-w-0">
        <Tile icon={Wallet} label="Total trip cost" value={fmt(totals.expenditureMinor)} hint={planned.length ? `+ ${fmt(totals.plannedMinor)} planned, not included` : "Paid expenses"} />
        <Tile icon={Users} label="Members" value={String(positions.length)} hint={`${positions.filter((p) => p.state !== "settled").length} not settled yet`} tone="ink" />
        <Tile icon={Receipt} label="Outstanding" value={fmt(totals.outstandingMinor)} hint={totals.outstandingMinor ? "Still to be paid back" : "Nothing left to pay"} tone="amber" />
        <Tile icon={ArrowRight} label="Transfers required" value={String(transfers.length)} hint={transfers.length ? "Simplified from all debts" : "All square"} />
      </div>

      {/* D. Progress */}
      {progressBase > 0 && (
        <Card className="p-5">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <p className="font-semibold text-ink">Settlement progress</p>
            <p className="text-sm tabular-nums text-ink-muted">
              <span className="font-semibold text-ink">{fmt(totals.settledMinor)}</span> of {fmt(progressBase)} settled ·{" "}
              <span className="font-semibold text-amber-700">{fmt(totals.outstandingMinor)}</span> remaining
            </p>
          </div>
          <div
            className="mt-3 h-3 overflow-hidden rounded-full bg-canvas ring-1 ring-inset ring-line"
            role="progressbar"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={pct}
            aria-label="Settled"
          >
            <div className="h-full rounded-full bg-brand-500 transition-all" style={{ width: `${pct}%` }} />
          </div>
          <p className="mt-2 text-xs text-ink-muted">
            {settledPayments.length} payment{settledPayments.length === 1 ? "" : "s"} recorded · {transfers.length} outstanding
          </p>
        </Card>
      )}

      {/* C. Payment instructions */}
      <section aria-label="Payments to make">
        <div className="mb-3">
          <h2 className="text-lg font-semibold text-ink">Payments to make</h2>
          <p className="text-sm text-ink-muted">
            The fewest payments we could find that settle everyone exactly. Debtors only pay, creditors only receive, and nobody pays themselves.
          </p>
        </div>
        {transfers.length === 0 ? (
          <div className="flex flex-col items-center rounded-2xl border border-dashed border-brand-200 bg-brand-50/40 px-6 py-10 text-center">
            <PartyPopper className="size-8 text-brand-600" />
            <p className="mt-3 text-lg font-semibold text-ink">{data.expenses.some((e) => e.status === "paid") ? "Everyone is settled up" : "Nothing to settle yet"}</p>
            <p className="mt-1 max-w-md text-sm text-ink-muted">
              {data.expenses.some((e) => e.status === "paid")
                ? "All balances are zero. Nobody owes anybody anything."
                : "Once paid expenses are added, payment instructions appear here."}
            </p>
          </div>
        ) : (
          <ul className="grid gap-3 md:grid-cols-2 [&>*]:min-w-0">
            {transfers.map((t) => {
              const from = person(t.from);
              const to = person(t.to);
              return (
                <li key={`${t.from}-${t.to}`}>
                  <Card className="h-full p-5">
                    <div className="flex items-center gap-2">
                      <PersonAvatar person={from} size="md" />
                      <ArrowRight className="size-4 shrink-0 text-ink-muted" aria-hidden />
                      <PersonAvatar person={to} size="md" />
                      <p className="ml-auto text-2xl font-bold tracking-tight text-ink tabular-nums">{fmt(t.amountMinor)}</p>
                    </div>
                    <p className="mt-3 text-[15px] text-ink">
                      <span className="font-semibold">{from.isYou ? "You" : from.name}</span> {from.isYou ? "pay" : "pays"}{" "}
                      <span className="font-semibold">{to.isYou ? "you" : to.name}</span> <span className="font-semibold">{fmt(t.amountMinor)}</span>
                    </p>
                    <p className="mt-1 text-sm text-ink-muted">
                      {from.isYou ? "Send" : `${from.name} sends`} {fmt(t.amountMinor)} to {to.isYou ? "you" : to.name} by UPI, cash or bank transfer.
                      Once it&apos;s received, {to.isYou ? "you" : to.name} or an admin marks it as settled.
                    </p>
                    <div className="mt-4 border-t border-line pt-3">
                      {canRecord(t) ? (
                        <Button size="sm" onClick={() => open({ type: "record", t })}>
                          <CheckCircle2 className="size-4" /> Mark as settled
                        </Button>
                      ) : (
                        <p className="text-xs text-ink-muted">Waiting for {to.name} or an admin to confirm.</p>
                      )}
                    </div>
                  </Card>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {/* Recorded payments */}
      {data.settlements.length > 0 && (
        <Card>
          <CardHeader title="Payments marked as settled" description="Recording a payment never changes the expenses; it only reduces what's still outstanding." />
          <ul className="divide-y divide-line px-5 pb-2 pt-2 sm:px-6">
            {[...data.settlements].reverse().map((s) => {
              const voided = s.status === "voided";
              return (
                <li key={s.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-3">
                  {voided ? <Undo2 className="size-4 text-ink-muted" /> : <CheckCircle2 className="size-4 text-brand-600" />}
                  <div className="min-w-0 flex-1 text-sm">
                    <p className={cn("text-ink", voided && "text-ink-muted line-through")}>
                      <span className="font-semibold">{nm(s.from)}</span> paid <span className="font-semibold">{nm(s.to)}</span>{" "}
                      <span className="font-semibold tabular-nums">{fmt(s.amountMinor)}</span>
                    </p>
                    <p className="text-xs text-ink-muted">
                      {when(s.settledAt)} · recorded by {person(s.recordedBy).name}
                      {voided && s.voidedBy && (
                        <>
                          {" "}
                          · undone by {person(s.voidedBy).name}
                          {s.voidReason ? `: “${s.voidReason}”` : ""}
                        </>
                      )}
                    </p>
                  </div>
                  {voided ? (
                    <span className="rounded-full bg-ink/5 px-2 py-0.5 text-xs font-semibold text-ink-muted">Undone</span>
                  ) : (
                    <>
                      <span className="rounded-full bg-brand-50 px-2 py-0.5 text-xs font-semibold text-brand-800 ring-1 ring-inset ring-brand-200">Settled</span>
                      {data.isAdmin && (
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => open({ type: "void", id: s.id, label: `${person(s.from).name} → ${person(s.to).name} ${fmt(s.amountMinor)}` })}
                        >
                          Undo
                        </Button>
                      )}
                    </>
                  )}
                </li>
              );
            })}
          </ul>
        </Card>
      )}

      {/* B. Member breakdown */}
      <Card>
        <CardHeader title="Member breakdown" description="Net = paid − consumed. Positive gets money back; negative owes." />
        <div className="mt-4 pb-2">
          <MemberBreakdownTable positions={positions} person={person} currency={data.currency} />
        </div>
      </Card>

      {/* Closure */}
      {!closed && data.isAdmin && (
        <Card className="p-5 sm:p-6">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
            <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-ink text-white">
              <Lock className="size-5" />
            </span>
            <div className="flex-1">
              <p className="font-semibold text-ink">Close the trip</p>
              <p className="text-sm text-ink-muted">
                Locks expenses and the itinerary and shows this as the final settlement. Payments can still be marked as settled, and you can reopen
                it later (with a reason, kept in the history).
              </p>
            </div>
            <Button variant="dark" onClick={() => open({ type: "close" })}>
              Review and close
            </Button>
          </div>
        </Card>
      )}
      {!closed && !data.isAdmin && <p className="text-center text-sm text-ink-muted">Only trip admins can close the trip.</p>}

      {data.events.length > 0 && (
        <Card>
          <CardHeader title="Trip history" description="Every time the trip was closed or reopened." />
          <ul className="space-y-2 px-5 pb-5 pt-3 sm:px-6">
            {data.events.map((e) => (
              <li key={e.id} className="flex items-start gap-2.5 text-sm">
                <History className="mt-0.5 size-4 shrink-0 text-ink-muted" />
                <span>
                  <span className="font-semibold text-ink">{e.action === "closed" ? "Closed" : "Reopened"}</span> by {person(e.actor).name} ·{" "}
                  <span className="text-ink-muted">{when(e.createdAt)}</span>
                  {e.reason && <span className="block text-ink-soft">“{e.reason}”</span>}
                </span>
              </li>
            ))}
          </ul>
        </Card>
      )}

      {/* Dialogs */}
      <Modal
        open={dialog?.type === "record"}
        onClose={() => !busy && setDialog(null)}
        title="Mark this payment as settled?"
        size="sm"
      >
        {dialog?.type === "record" && (
          <DialogBody
            error={dialogError}
            busy={busy}
            onCancel={() => setDialog(null)}
            confirmLabel="Yes, it's been paid"
            onConfirm={() => {
              const t = dialog.t;
              const id = newRequestId();
              run(() => api.record(t.from, t.to, t.amountMinor, id));
            }}
          >
            <p className="text-sm text-ink-soft">
              Confirm that <span className="font-semibold text-ink">{person(dialog.t.from).name}</span> has paid{" "}
              <span className="font-semibold text-ink">{person(dialog.t.to).name}</span>{" "}
              <span className="font-semibold text-ink">{fmt(dialog.t.amountMinor)}</span>. This is recorded with your name and the time. It doesn&apos;t
              change any expense.
            </p>
          </DialogBody>
        )}
      </Modal>

      <Modal open={dialog?.type === "void"} onClose={() => !busy && setDialog(null)} title="Undo this payment?" size="sm">
        {dialog?.type === "void" && (
          <DialogBody
            error={dialogError}
            busy={busy}
            onCancel={() => setDialog(null)}
            confirmLabel="Undo payment"
            danger
            onConfirm={() => {
              const id = dialog.id;
              run(() => api.voidPayment(id, text));
            }}
          >
            <p className="text-sm text-ink-soft">
              <span className="font-semibold text-ink">{dialog.label}</span> will be marked as undone and the amount becomes outstanding again. The record
              is kept for the history.
            </p>
            <Field label="Reason (optional)" htmlFor="void-reason">
              <Input id="void-reason" value={text} onChange={(e) => setText(e.target.value)} maxLength={500} placeholder="e.g. Recorded by mistake" />
            </Field>
          </DialogBody>
        )}
      </Modal>

      <Modal open={dialog?.type === "close"} onClose={() => !busy && setDialog(null)} title={`Close ${data.tripName}?`}>
        {dialog?.type === "close" && (
          <DialogBody error={dialogError} busy={busy} onCancel={() => setDialog(null)} confirmLabel="Close trip" onConfirm={() => run(() => api.close(text))}>
            <div className="grid grid-cols-2 gap-3 text-sm">
              <Stat label="Total expenditure" value={fmt(totals.expenditureMinor)} />
              <Stat label="Outstanding" value={fmt(totals.outstandingMinor)} />
            </div>
            {planned.length > 0 && (
              <p className="flex gap-2 rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-900">
                <CalendarClock className="mt-0.5 size-4 shrink-0" />
                {planned.length} planned expense{planned.length === 1 ? " is" : "s are"} still not marked as paid ({fmt(totals.plannedMinor)}) and{" "}
                {planned.length === 1 ? "isn't" : "aren't"} part of the settlement. Mark {planned.length === 1 ? "it" : "them"} paid or delete{" "}
                {planned.length === 1 ? "it" : "them"} first if {planned.length === 1 ? "it was" : "they were"} actually spent.
              </p>
            )}
            <div>
              <p className="text-sm font-semibold text-ink">Outstanding balances</p>
              <ul className="mt-1.5 space-y-1 text-sm">
                {positions.filter((p) => p.remainingMinor !== 0).length === 0 && <li className="text-ink-muted">Everyone is settled.</li>}
                {positions
                  .filter((p) => p.remainingMinor !== 0)
                  .map((p) => (
                    <li key={p.userId} className="flex items-center justify-between gap-2">
                      <span className="flex items-center gap-2">
                        {person(p.userId).name} <StatePill state={p.state} />
                      </span>
                      <SignedAmount minor={p.remainingMinor} currency={data.currency} />
                    </li>
                  ))}
              </ul>
            </div>
            {transfers.length > 0 && (
              <div>
                <p className="text-sm font-semibold text-ink">Proposed settlement</p>
                <ul className="mt-1.5 space-y-1 text-sm text-ink-soft">
                  {transfers.map((t) => (
                    <li key={`${t.from}-${t.to}`}>
                      {person(t.from).name} pays {person(t.to).name} <span className="font-semibold text-ink tabular-nums">{fmt(t.amountMinor)}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
            <Field label="Note for the history (optional)" htmlFor="close-note">
              <Input id="close-note" value={text} onChange={(e) => setText(e.target.value)} maxLength={500} placeholder="e.g. Back home, settling up by Sunday" />
            </Field>
            <p className="text-xs text-ink-muted">
              Closing keeps every expense, member and payment. Members won&apos;t be able to add expenses or change the itinerary until an admin reopens
              the trip.
            </p>
          </DialogBody>
        )}
      </Modal>

      <Modal open={dialog?.type === "reopen"} onClose={() => !busy && setDialog(null)} title="Reopen the trip?" size="sm">
        {dialog?.type === "reopen" && (
          <DialogBody
            error={dialogError}
            busy={busy}
            onCancel={() => setDialog(null)}
            confirmLabel="Reopen trip"
            disabled={text.trim().length < 3}
            onConfirm={() => run(() => api.reopen(text))}
          >
            <p className="text-sm text-ink-soft">Members will be able to add and edit expenses again, which can change the settlement.</p>
            <Field label="Reason (kept in the trip history)" htmlFor="reopen-reason" hint="At least 3 characters.">
              <Input id="reopen-reason" value={text} onChange={(e) => setText(e.target.value)} maxLength={500} placeholder="e.g. Forgot the airport taxi" autoFocus />
            </Field>
          </DialogBody>
        )}
      </Modal>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl bg-canvas px-3 py-2">
      <p className="text-xs text-ink-muted">{label}</p>
      <p className="font-bold tabular-nums text-ink">{value}</p>
    </div>
  );
}

function DialogBody({
  children,
  error,
  busy,
  onCancel,
  onConfirm,
  confirmLabel,
  danger,
  disabled,
}: {
  children: ReactNode;
  error: string | null;
  busy: boolean;
  onCancel: () => void;
  onConfirm: () => void;
  confirmLabel: string;
  danger?: boolean;
  disabled?: boolean;
}) {
  return (
    <div className="space-y-4">
      {children}
      {error && (
        <div role="alert" className="flex gap-2.5 rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-900">
          <AlertTriangle className="mt-0.5 size-4 shrink-0" /> {error}
        </div>
      )}
      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <Button variant="ghost" onClick={onCancel} disabled={busy}>
          Cancel
        </Button>
        <Button
          onClick={onConfirm}
          disabled={busy || disabled}
          className={danger ? "bg-rose-600 hover:bg-rose-700 focus-visible:outline-rose-600" : undefined}
        >
          {busy && <Loader2 className="size-4 animate-spin" />}
          {confirmLabel}
        </Button>
      </div>
    </div>
  );
}

