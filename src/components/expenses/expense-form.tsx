"use client";

import { useMemo, useState } from "react";
import { AlertTriangle, CalendarClock, CheckCircle2, Equal, Loader2, ShieldCheck, SlidersHorizontal, Users, X } from "lucide-react";
import {
  CATEGORIES,
  CATEGORY_LABELS,
  buildExpenseShares,
  defaultParticipants,
  eligibility,
  minorDigits,
  minorToInput,
  parseAmountToMinor,
  periodsFor,
  splitEqual,
  type ExpenseCategory,
  type ExpenseRecord,
  type ExpenseStatus,
  type SplitType,
} from "@/lib/expenses/engine";
import type { ExpenseBoardData, ExpenseInput, ExpensePerson } from "@/lib/expenses/types";
import { currencySymbol, formatMinor } from "@/lib/expenses/money";
import { formatInstant, todayIn } from "@/lib/expenses/dates";
import { CATEGORY_ICONS } from "@/components/trips/category-icon";
import { Button } from "@/components/ui/button";
import { Field, Input, Select } from "@/components/ui/field";
import { cn } from "@/lib/format";
import { PersonAvatar } from "./person-chip";

type Board = Pick<ExpenseBoardData, "people" | "memberships" | "timeZone" | "currency" | "isAdmin" | "me" | "startDate" | "endDate">;

export function ExpenseForm({
  board,
  initial,
  initialStatus = "paid",
  onSubmit,
  onCancel,
  pending,
  serverError,
}: {
  board: Board;
  initial: ExpenseRecord | null;
  initialStatus?: ExpenseStatus;
  onSubmit: (input: ExpenseInput) => void;
  onCancel: () => void;
  pending: boolean;
  serverError: string | null;
}) {
  const digits = minorDigits(board.currency);
  const symbol = currencySymbol(board.currency);
  const nameOf = (id: string) => board.people.find((p) => p.userId === id)?.name ?? "Someone";

  const firstDate = () => {
    const today = todayIn(board.timeZone);
    return today >= board.startDate && today <= board.endDate ? today : board.startDate;
  };

  const [title, setTitle] = useState(initial?.title ?? "");
  const [amountText, setAmountText] = useState(initial ? minorToInput(initial.amountMinor, digits) : "");
  const [category, setCategory] = useState<ExpenseCategory>(initial?.category ?? "food");
  const [date, setDate] = useState(initial?.expenseDate ?? firstDate);
  const [time, setTime] = useState(initial?.expenseTime ?? "");
  const [status, setStatus] = useState<ExpenseStatus>(initial?.status ?? initialStatus);
  const [splitType, setSplitType] = useState<SplitType>(initial?.splitType ?? "equal");
  const [notes, setNotes] = useState(initial?.notes ?? "");
  const [paidBy, setPaidBy] = useState(() => {
    if (initial) return initial.paidBy;
    const when = { expenseDate: date, expenseTime: time || null };
    const meOk = eligibility(periodsFor(board.memberships, board.me), when, board.timeZone).eligible;
    return meOk ? board.me : (defaultParticipants(board.memberships, when, board.timeZone)[0] ?? board.me);
  });
  const [selected, setSelected] = useState<string[]>(() =>
    initial ? initial.shares.map((s) => s.userId) : defaultParticipants(board.memberships, { expenseDate: date, expenseTime: time || null }, board.timeZone),
  );
  const [exactText, setExactText] = useState<Record<string, string>>(() =>
    Object.fromEntries((initial?.shares ?? []).map((s) => [s.userId, minorToInput(s.shareMinor, digits)])),
  );
  // Until someone ticks a box, the participant list follows the date.
  const [touched, setTouched] = useState(initial !== null);
  const [localError, setLocalError] = useState<string | null>(null);
  const [showErrors, setShowErrors] = useState(false);

  const when = { expenseDate: date, expenseTime: time || null };
  const previous = initial ? { expenseDate: initial.expenseDate, expenseTime: initial.expenseTime, shares: initial.shares } : undefined;
  const sameWhen = !!previous && previous.expenseDate === date && previous.expenseTime === (time || null);

  const changeWhen = (nextDate: string, nextTime: string) => {
    setDate(nextDate);
    setTime(nextTime);
    if (!touched && /^\d{4}-\d{2}-\d{2}$/.test(nextDate)) {
      setSelected(defaultParticipants(board.memberships, { expenseDate: nextDate, expenseTime: nextTime || null }, board.timeZone));
    }
  };

  const amount = parseAmountToMinor(amountText, digits);
  const amountMinor = amount.ok ? amount.value : 0;

  // Everyone who has ever been on the trip, eligible ones first.
  const rows = useMemo(() => {
    return board.people
      .map((p) => {
        const e = eligibility(periodsFor(board.memberships, p.userId), when, board.timeZone);
        const kept = sameWhen ? previous!.shares.find((s) => s.userId === p.userId) : undefined;
        return { person: p, e, kept };
      })
      .sort((a, b) => Number(b.e.eligible) - Number(a.e.eligible));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [board.people, board.memberships, board.timeZone, date, time, sameWhen]);

  const toggle = (id: string) => {
    setTouched(true);
    setSelected((cur) => (cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id]));
  };
  const selectOnTrip = () => {
    setTouched(true);
    setSelected(defaultParticipants(board.memberships, when, board.timeZone));
  };

  const equalPreview = splitType === "equal" && amount.ok && selected.length > 0 ? splitEqual(amountMinor, selected, paidBy) : null;
  const exactParsed = selected.map((id) => {
    const r = parseAmountToMinor(exactText[id] ?? "", digits);
    return { userId: id, text: exactText[id] ?? "", shareMinor: r.ok ? r.value : null, error: r.ok ? null : r.error };
  });
  const exactSum = exactParsed.reduce((s, x) => s + (x.shareMinor ?? 0), 0);
  const exactDiff = amountMinor - exactSum;

  const fillEqual = () => {
    if (!amount.ok || selected.length === 0) return;
    const r = splitEqual(amountMinor, selected, paidBy);
    if (r.ok) setExactText(Object.fromEntries(r.value.map((s) => [s.userId, minorToInput(s.shareMinor, digits)])));
  };

  const submit = (ev: React.FormEvent) => {
    ev.preventDefault();
    setShowErrors(true);
    if (!title.trim()) return setLocalError("Give the expense a title.");
    if (!amount.ok) return setLocalError(amount.error);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return setLocalError("Choose a date.");
    if (splitType === "exact") {
      const bad = exactParsed.find((x) => x.shareMinor === null);
      if (bad) return setLocalError(`${nameOf(bad.userId)}: ${bad.error}`);
      if (exactDiff !== 0) {
        return setLocalError(
          exactDiff > 0
            ? `The individual amounts are ${formatMinor(exactDiff, board.currency)} short of the total.`
            : `The individual amounts are ${formatMinor(-exactDiff, board.currency)} more than the total.`,
        );
      }
    }
    const participants = selected.map((userId) => ({
      userId,
      shareMinor: splitType === "exact" ? (exactParsed.find((x) => x.userId === userId)?.shareMinor ?? 0) : undefined,
    }));
    const check = buildExpenseShares(
      { amountMinor, splitType, paidBy, expenseDate: date, expenseTime: time || null, participants },
      { memberships: board.memberships, timeZone: board.timeZone, callerIsAdmin: board.isAdmin, previous, nameOf },
    );
    if (!check.ok) return setLocalError(check.error);
    setLocalError(null);
    onSubmit({
      id: initial?.id ?? null,
      title: title.trim(),
      amountMinor,
      category,
      expenseDate: date,
      expenseTime: time || null,
      paidBy,
      splitType,
      status,
      notes,
      participants,
    });
  };

  const shownError = localError ?? serverError;
  const payers = board.people.filter((p) => periodsFor(board.memberships, p.userId).length > 0);

  return (
    <form onSubmit={submit} noValidate className="space-y-5">
      {/* Planned vs paid */}
      <div role="radiogroup" aria-label="Expense status" className="grid grid-cols-2 gap-1 rounded-xl bg-canvas p-1 ring-1 ring-inset ring-line">
        {(
          [
            { v: "paid", label: "Paid", icon: CheckCircle2, hint: "Money has been spent" },
            { v: "planned", label: "Planned", icon: CalendarClock, hint: "Booked or expected, not paid yet" },
          ] as const
        ).map((o) => (
          <button
            key={o.v}
            type="button"
            role="radio"
            aria-checked={status === o.v}
            onClick={() => setStatus(o.v)}
            className={cn(
              "flex items-center justify-center gap-2 rounded-lg px-3 py-2 text-sm font-semibold transition",
              status === o.v ? "bg-surface text-ink shadow-sm ring-1 ring-line" : "text-ink-muted hover:text-ink",
            )}
          >
            <o.icon className={cn("size-4", status === o.v && (o.v === "paid" ? "text-brand-600" : "text-amber-600"))} />
            {o.label}
          </button>
        ))}
      </div>
      {status === "planned" && (
        <p className="-mt-3 text-xs text-ink-muted">
          Planned expenses (hotel bookings, tickets, rentals) are listed separately and don&apos;t affect balances until you mark them paid. Marking
          paid updates the same entry, so it&apos;s never counted twice.
        </p>
      )}

      <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_11rem]">
        <Field label="Title" htmlFor="exp-title">
          <Input
            id="exp-title"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="e.g. Dinner at Chokhi Dhani"
            maxLength={120}
            autoFocus
            aria-invalid={showErrors && !title.trim()}
          />
        </Field>
        <Field label="Total amount" htmlFor="exp-amount" error={showErrors && !amount.ok && amountText ? amount.error : undefined}>
          <div className="relative">
            <span className="pointer-events-none absolute inset-y-0 left-3.5 flex items-center text-[15px] font-semibold text-ink-muted">{symbol}</span>
            <Input
              id="exp-amount"
              inputMode="decimal"
              autoComplete="off"
              value={amountText}
              onChange={(e) => setAmountText(e.target.value)}
              placeholder={digits ? "0.00" : "0"}
              className="pl-8 text-right font-semibold tabular-nums"
              aria-invalid={showErrors && !amount.ok}
            />
          </div>
        </Field>
      </div>

      <fieldset>
        <legend className="text-sm font-semibold text-ink">Category</legend>
        <div role="radiogroup" aria-label="Category" className="mt-1.5 grid grid-cols-3 gap-2 sm:grid-cols-6">
          {CATEGORIES.map((c) => {
            const Icon = CATEGORY_ICONS[c];
            return (
              <button
                key={c}
                type="button"
                role="radio"
                aria-checked={category === c}
                onClick={() => setCategory(c)}
                className={cn(
                  "flex flex-col items-center gap-1 rounded-xl border px-2 py-2.5 text-xs font-semibold transition",
                  category === c ? "border-brand-500 bg-brand-50 text-brand-800 ring-2 ring-brand-100" : "border-line text-ink-soft hover:border-line-strong hover:bg-canvas",
                )}
              >
                <Icon className="size-4" aria-hidden />
                {CATEGORY_LABELS[c]}
              </button>
            );
          })}
        </div>
      </fieldset>

      <div className="grid gap-4 sm:grid-cols-3">
        <Field label="Date" htmlFor="exp-date" hint={status === "planned" ? "When it's due or used" : undefined}>
          <Input id="exp-date" type="date" value={date} onChange={(e) => changeWhen(e.target.value, time)} required />
        </Field>
        <Field label="Time (optional)" htmlFor="exp-time" hint={`Trip time zone: ${board.timeZone}`}>
          <div className="relative">
            <Input id="exp-time" type="time" value={time} onChange={(e) => changeWhen(date, e.target.value)} />
            {time && (
              <button
                type="button"
                onClick={() => changeWhen(date, "")}
                className="absolute inset-y-0 right-9 flex items-center px-1 text-ink-muted hover:text-ink"
                aria-label="Clear time"
              >
                <X className="size-4" />
              </button>
            )}
          </div>
        </Field>
        <Field label="Paid by" htmlFor="exp-payer" hint={status === "planned" ? "Who will pay or has booked it" : undefined}>
          <Select id="exp-payer" value={paidBy} onChange={(e) => setPaidBy(e.target.value)}>
            {payers.map((p) => (
              <option key={p.userId} value={p.userId}>
                {p.name}
                {p.isYou ? " (you)" : ""}
              </option>
            ))}
          </Select>
        </Field>
      </div>

      {/* Split type */}
      <fieldset>
        <legend className="text-sm font-semibold text-ink">Split</legend>
        <div role="radiogroup" aria-label="Split type" className="mt-1.5 grid grid-cols-2 gap-2">
          {(
            [
              { v: "equal", label: "Equally", hint: "Same share for everyone selected", icon: Equal },
              { v: "exact", label: "Exact amounts", hint: "Enter each person's share", icon: SlidersHorizontal },
            ] as const
          ).map((o) => (
            <button
              key={o.v}
              type="button"
              role="radio"
              aria-checked={splitType === o.v}
              onClick={() => {
                setSplitType(o.v);
                if (o.v === "exact" && Object.keys(exactText).length === 0) fillEqual();
              }}
              className={cn(
                "flex items-start gap-2.5 rounded-xl border p-3 text-left transition",
                splitType === o.v ? "border-brand-500 bg-brand-50 ring-2 ring-brand-100" : "border-line hover:border-line-strong hover:bg-canvas",
              )}
            >
              <o.icon className={cn("mt-0.5 size-4 shrink-0", splitType === o.v ? "text-brand-700" : "text-ink-muted")} />
              <span>
                <span className="block text-sm font-semibold text-ink">{o.label}</span>
                <span className="block text-xs text-ink-muted">{o.hint}</span>
              </span>
            </button>
          ))}
        </div>
      </fieldset>

      {/* Participants */}
      <fieldset>
        <div className="flex flex-wrap items-end justify-between gap-2">
          <legend className="text-sm font-semibold text-ink">
            Split between <span className="font-normal text-ink-muted">({selected.length} selected)</span>
          </legend>
          <div className="flex gap-1">
            <Button type="button" variant="ghost" size="sm" onClick={selectOnTrip}>
              <Users className="size-3.5" /> Everyone on the trip then
            </Button>
            {splitType === "exact" && (
              <Button type="button" variant="ghost" size="sm" onClick={fillEqual} disabled={!amount.ok || selected.length === 0}>
                <Equal className="size-3.5" /> Fill equally
              </Button>
            )}
          </div>
        </div>
        <ul className="mt-2 divide-y divide-line overflow-hidden rounded-xl border border-line">
          {rows.map(({ person, e, kept }) => {
            const isSel = selected.includes(person.userId);
            const allowed = e.eligible || board.isAdmin || !!kept;
            const share = equalPreview?.ok ? equalPreview.value.find((s) => s.userId === person.userId)?.shareMinor : undefined;
            const ex = exactParsed.find((x) => x.userId === person.userId);
            return (
              <li key={person.userId} className={cn("flex flex-wrap items-center gap-x-3 gap-y-2 px-3 py-2.5", !allowed && "bg-canvas/60")}>
                <label className={cn("flex min-w-0 flex-1 items-center gap-3", allowed ? "cursor-pointer" : "cursor-not-allowed")}>
                  <input
                    type="checkbox"
                    checked={isSel}
                    disabled={!allowed}
                    onChange={() => toggle(person.userId)}
                    className="size-4 shrink-0 rounded border-line-strong accent-coral-600"
                    aria-describedby={e.eligible ? undefined : `why-${person.userId}`}
                  />
                  <PersonAvatar person={person} />
                  <span className="min-w-0">
                    <span className="flex flex-wrap items-center gap-1.5 text-sm font-semibold text-ink">
                      {person.name}
                      {person.isYou && <span className="font-normal text-ink-muted">(you)</span>}
                      {person.userId === paidBy && (
                        <span className="rounded-full bg-brand-600 px-1.5 py-px text-[10px] font-bold uppercase tracking-wide text-white">Paid</span>
                      )}
                    </span>
                    {!e.eligible && (
                      <span id={`why-${person.userId}`} className="block text-xs text-ink-muted">
                        {eligibilityNote(e, board.timeZone)}
                        {!allowed ? " · only an admin can add them" : kept && !board.isAdmin ? " · already in this split" : ""}
                      </span>
                    )}
                    {!e.eligible && isSel && (
                      <span className="mt-0.5 inline-flex items-center gap-1 text-xs font-semibold text-amber-700">
                        <ShieldCheck className="size-3.5" /> {kept ? "Kept from the saved split" : "Admin override"}
                      </span>
                    )}
                  </span>
                </label>
                {isSel && splitType === "equal" && (
                  <span className="ml-auto text-sm font-semibold tabular-nums text-ink">{share !== undefined ? formatMinor(share, board.currency) : "—"}</span>
                )}
                {isSel && splitType === "exact" && (
                  <div className="relative ml-auto w-32">
                    <span className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-sm text-ink-muted">{symbol}</span>
                    <Input
                      aria-label={`${person.name}'s share`}
                      inputMode="decimal"
                      value={ex?.text ?? ""}
                      onChange={(ev) => setExactText((cur) => ({ ...cur, [person.userId]: ev.target.value }))}
                      className="py-1.5 pl-7 text-right text-sm tabular-nums"
                      aria-invalid={showErrors && !!ex?.error}
                    />
                  </div>
                )}
              </li>
            );
          })}
        </ul>

        {splitType === "exact" && selected.length > 0 && (
          <div
            aria-live="polite"
            className={cn(
              "mt-2 flex items-center justify-between rounded-xl px-3 py-2 text-sm font-semibold tabular-nums",
              !amount.ok ? "bg-canvas text-ink-muted" : exactDiff === 0 ? "bg-brand-50 text-brand-800" : "bg-amber-50 text-amber-800",
            )}
          >
            <span>
              {formatMinor(exactSum, board.currency)} of {amount.ok ? formatMinor(amountMinor, board.currency) : "—"}
            </span>
            <span>
              {!amount.ok
                ? "Enter the total first"
                : exactDiff === 0
                  ? "Adds up ✓"
                  : exactDiff > 0
                    ? `${formatMinor(exactDiff, board.currency)} left to assign`
                    : `${formatMinor(-exactDiff, board.currency)} too much`}
            </span>
          </div>
        )}
        {splitType === "equal" && equalPreview?.ok && amountMinor % selected.length !== 0 && (
          <p className="mt-2 text-xs text-ink-muted">
            {formatMinor(amountMinor, board.currency)} doesn&apos;t divide evenly by {selected.length}; the extra{" "}
            {amountMinor % selected.length === 1 ? (digits ? "paisa goes" : "unit goes") : `${amountMinor % selected.length} ${digits ? "paise go" : "units go"}`} to{" "}
            {selected.includes(paidBy) ? "the payer first" : "the first people in the list"}, so the shares add up exactly.
          </p>
        )}
        {equalPreview && !equalPreview.ok && <p className="mt-2 text-xs font-medium text-rose-600">{equalPreview.error}</p>}
      </fieldset>

      <Field label="Notes (optional)" htmlFor="exp-notes">
        <textarea
          id="exp-notes"
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          rows={2}
          maxLength={2000}
          placeholder="Booking reference, what it covered…"
          className="block w-full rounded-xl border border-line bg-surface px-3.5 py-2.5 text-[15px] text-ink shadow-sm placeholder:text-ink-muted/70 focus:border-ocean-500 focus:outline-none focus:ring-4 focus:ring-ocean-100"
        />
      </Field>

      {shownError && (
        <div role="alert" className="flex gap-2.5 rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-900">
          <AlertTriangle className="mt-0.5 size-4 shrink-0" />
          {shownError}
        </div>
      )}

      <div className="flex flex-col-reverse gap-2 border-t border-line pt-4 sm:flex-row sm:items-center sm:justify-end">
        <Button type="button" variant="ghost" onClick={onCancel} disabled={pending}>
          Cancel
        </Button>
        <Button type="submit" disabled={pending}>
          {pending && <Loader2 className="size-4 animate-spin" />}
          {initial ? "Save changes" : status === "planned" ? "Add planned expense" : "Add expense"}
        </Button>
      </div>
    </form>
  );
}

function eligibilityNote(e: ReturnType<typeof eligibility>, timeZone: string) {
  if (e.eligible) return "";
  if (e.reason === "joined-later") return `Joined ${formatInstant(e.at, timeZone)}, after this date`;
  if (e.reason === "left-earlier") return `Left ${formatInstant(e.at, timeZone)}, before this date`;
  return "Not a member";
}

export type { ExpensePerson };
