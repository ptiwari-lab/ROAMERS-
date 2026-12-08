"use client";

import { useMemo, useState, useTransition } from "react";
import {
  AlertTriangle,
  CalendarClock,
  CheckCircle2,
  Clock,
  FilterX,
  Loader2,
  Pencil,
  Plus,
  Receipt,
  ShieldCheck,
  Trash2,
  Undo2,
  Wallet,
  Lock,
  PiggyBank,
} from "lucide-react";
import {
  CATEGORIES,
  CATEGORY_LABELS,
  membershipConflicts,
  summarize,
  type ExpenseCategory,
  type ExpenseRecord,
  type ExpenseStatus,
} from "@/lib/expenses/engine";
import type { ApiResult, ExpenseApi, ExpenseBoardData, ExpenseInput, ExpensePerson } from "@/lib/expenses/types";
import { formatMinor } from "@/lib/expenses/money";
import { formatClock, formatDay, tripDayNumber } from "@/lib/expenses/dates";
import { CategoryIcon } from "@/components/trips/category-icon";
import { Modal } from "@/components/ui/modal";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Select } from "@/components/ui/field";
import { cn } from "@/lib/format";
import { ExpenseForm } from "./expense-form";
import { PersonAvatar } from "./person-chip";

type DialogState = { mode: "add"; status: ExpenseStatus } | { mode: "edit"; expense: ExpenseRecord };
type StatusFilter = "all" | ExpenseStatus;

export function ExpenseBoard({
  data,
  api,
  readOnlyReason,
  budget = null,
}: {
  data: ExpenseBoardData;
  api: ExpenseApi;
  readOnlyReason?: string;
  /** Trip budget (paise): used = paid + committed request shares. Display only. */
  budget?: { total: number; used: number; committed: number } | null;
}) {
  const [dialog, setDialog] = useState<DialogState | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<ExpenseRecord | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [dialogError, setDialogError] = useState<string | null>(null);
  const [, startTransition] = useTransition();

  const [fCategory, setFCategory] = useState<"all" | ExpenseCategory>("all");
  const [fDate, setFDate] = useState("all");
  const [fPayer, setFPayer] = useState("all");
  const [fStatus, setFStatus] = useState<StatusFilter>("all");

  const personById = useMemo(() => new Map(data.people.map((p) => [p.userId, p])), [data.people]);
  const person = (id: string): ExpensePerson =>
    personById.get(id) ?? { userId: id, name: "Former member", avatarClass: "bg-ink/10 text-ink-soft", isAdmin: false, active: false, isYou: false };

  const totals = summarize(data.expenses);
  const myShare = data.expenses.reduce((s, e) => s + (e.shares.find((x) => x.userId === data.me)?.shareMinor ?? 0), 0);
  const myPaidShare = data.expenses
    .filter((e) => e.status === "paid")
    .reduce((s, e) => s + (e.shares.find((x) => x.userId === data.me)?.shareMinor ?? 0), 0);

  const filtered = data.expenses.filter(
    (e) =>
      (fCategory === "all" || e.category === fCategory) &&
      (fDate === "all" || e.expenseDate === fDate) &&
      (fPayer === "all" || e.paidBy === fPayer) &&
      (fStatus === "all" || e.status === fStatus),
  );
  const filtering = fCategory !== "all" || fDate !== "all" || fPayer !== "all" || fStatus !== "all";
  const clearFilters = () => {
    setFCategory("all");
    setFDate("all");
    setFPayer("all");
    setFStatus("all");
  };

  const groups = useMemo(() => {
    const sorted = [...filtered].sort(
      (a, b) =>
        a.expenseDate.localeCompare(b.expenseDate) || (a.expenseTime ?? "").localeCompare(b.expenseTime ?? "") || a.title.localeCompare(b.title),
    );
    const map = new Map<string, ExpenseRecord[]>();
    for (const e of sorted) map.set(e.expenseDate, [...(map.get(e.expenseDate) ?? []), e]);
    return [...map.entries()];
  }, [filtered]);

  const dates = [...new Set(data.expenses.map((e) => e.expenseDate))].sort();
  const payers = [...new Set(data.expenses.map((e) => e.paidBy))];

  const canChange = (e: ExpenseRecord) => data.canEdit && (data.isAdmin || e.createdBy === data.me || e.paidBy === data.me);

  const run = (key: string, fn: () => Promise<ApiResult>, opts: { inDialog?: boolean; onOk?: () => void } = {}) => {
    setError(null);
    setDialogError(null);
    setBusy(key);
    startTransition(async () => {
      let res: ApiResult;
      try {
        res = await fn();
      } catch {
        res = { ok: false, error: "Couldn't reach the server. Check your connection and try again." };
      }
      startTransition(() => {
        if (res.ok) opts.onOk?.();
        else if (opts.inDialog) setDialogError(res.error);
        else setError(res.error);
        setBusy(null);
      });
    });
  };

  const submit = (input: ExpenseInput) => run("dialog", () => api.save(input), { inDialog: true, onOk: () => setDialog(null) });
  const open = (d: DialogState) => {
    setDialogError(null);
    setDialog(d);
  };

  return (
    <div className="space-y-6">
      {/* Header + quick add */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h2 className="text-xl font-extrabold tracking-tight text-ink">Expenses</h2>
          <p className="text-sm text-ink-muted">
            Shares are worked out to the paisa and saved with each expense, so they never change when people join or leave.
          </p>
        </div>
        {data.canEdit && (
          <div className="flex gap-2">
            <Button variant="secondary" onClick={() => open({ mode: "add", status: "planned" })} className="flex-1 sm:flex-none">
              <CalendarClock className="size-4" /> Planned
            </Button>
            <Button onClick={() => open({ mode: "add", status: "paid" })} className="flex-1 sm:flex-none">
              <Plus className="size-4" /> Add expense
            </Button>
          </div>
        )}
      </div>

      {readOnlyReason && (
        <p className="rounded-xl border border-line bg-canvas px-4 py-3 text-sm text-ink-soft">{readOnlyReason}</p>
      )}

      {/* Summary */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4 [&>*]:min-w-0">
        <SummaryTile icon={Wallet} label="Actual spent" value={formatMinor(totals.paidMinor, data.currency)} hint={`${totals.paidCount} paid`} />
        <SummaryTile
          icon={CalendarClock}
          label="Planned"
          value={formatMinor(totals.plannedMinor, data.currency)}
          hint={totals.plannedCount ? `${totals.plannedCount} not paid yet` : "Nothing pre-booked"}
          tone="amber"
        />
        {budget ? (
          <SummaryTile
            icon={PiggyBank}
            label="Budget left"
            value={formatMinor(Math.max(0, budget.total - budget.used), data.currency)}
            hint={
              budget.used > budget.total
                ? `${formatMinor(budget.used - budget.total, data.currency)} over ${formatMinor(budget.total, data.currency)}`
                : `of ${formatMinor(budget.total, data.currency)}${budget.committed ? ` · ${formatMinor(budget.committed, data.currency)} committed` : ""}`
            }
            tone={budget.used > budget.total ? "coral" : "ocean"}
          />
        ) : (
          <SummaryTile icon={Receipt} label="Expenses" value={String(totals.count)} hint={`${formatMinor(totals.totalMinor, data.currency)} incl. planned`} tone="ocean" />
        )}
        <SummaryTile
          icon={CheckCircle2}
          label="Your share"
          value={formatMinor(myPaidShare, data.currency)}
          hint={myShare !== myPaidShare ? `+ ${formatMinor(myShare - myPaidShare, data.currency)} planned` : "Of paid expenses"}
          tone="coral"
        />
      </div>

      {error && (
        <div role="alert" className="flex items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-900">
          <AlertTriangle className="mt-0.5 size-4 shrink-0" />
          <span className="flex-1">{error}</span>
          <button onClick={() => setError(null)} className="text-xs font-semibold underline">
            Dismiss
          </button>
        </div>
      )}

      {data.expenses.length === 0 ? (
        <div className="flex flex-col items-center rounded-2xl border border-dashed border-line-strong bg-surface/60 px-6 py-12 text-center">
          <span className="flex size-12 items-center justify-center rounded-2xl bg-brand-50 text-brand-600">
            <Receipt className="size-6" />
          </span>
          <p className="mt-4 text-lg font-semibold text-ink">No expenses yet</p>
          <p className="mt-1.5 max-w-md text-sm text-ink-muted">
            Add what the group spends: who paid, and who it&apos;s split between. Already booked a hotel or tickets? Add it as planned.
          </p>
          {data.canEdit && (
            <Button className="mt-5" onClick={() => open({ mode: "add", status: "paid" })}>
              <Plus className="size-4" /> Add the first expense
            </Button>
          )}
        </div>
      ) : (
        <>
          {/* Filters */}
          <div className="flex flex-wrap items-center gap-2" aria-label="Filters">
            <div role="radiogroup" aria-label="Status" className="flex rounded-xl bg-canvas p-1 ring-1 ring-inset ring-line">
              {(["all", "paid", "planned"] as const).map((s) => (
                <button
                  key={s}
                  role="radio"
                  aria-checked={fStatus === s}
                  onClick={() => setFStatus(s)}
                  className={cn(
                    "rounded-lg px-3 py-1.5 text-sm font-semibold capitalize transition",
                    fStatus === s ? "bg-surface text-ink shadow-sm ring-1 ring-line" : "text-ink-muted hover:text-ink",
                  )}
                >
                  {s}
                </button>
              ))}
            </div>
            <Select aria-label="Category" value={fCategory} onChange={(e) => setFCategory(e.target.value as typeof fCategory)} className="w-auto! min-w-0 py-2 text-sm">
              <option value="all">All categories</option>
              {CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {CATEGORY_LABELS[c]}
                </option>
              ))}
            </Select>
            <Select aria-label="Date" value={fDate} onChange={(e) => setFDate(e.target.value)} className="w-auto! min-w-0 py-2 text-sm">
              <option value="all">All dates</option>
              {dates.map((d) => {
                const day = tripDayNumber(d, data.startDate, data.endDate);
                return (
                  <option key={d} value={d}>
                    {formatDay(d)}
                    {day ? ` · Day ${day}` : ""}
                  </option>
                );
              })}
            </Select>
            <Select aria-label="Paid by" value={fPayer} onChange={(e) => setFPayer(e.target.value)} className="w-auto! min-w-0 py-2 text-sm">
              <option value="all">Anyone paid</option>
              {payers.map((id) => (
                <option key={id} value={id}>
                  Paid by {person(id).name}
                </option>
              ))}
            </Select>
            {filtering && (
              <Button variant="ghost" size="sm" onClick={clearFilters}>
                <FilterX className="size-4" /> Clear
              </Button>
            )}
            {filtering && (
              <span className="ml-auto text-sm text-ink-muted" aria-live="polite">
                {filtered.length} of {data.expenses.length} ·{" "}
                {formatMinor(
                  filtered.reduce((s, e) => s + e.amountMinor, 0),
                  data.currency,
                )}
              </span>
            )}
          </div>

          {groups.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-line-strong px-6 py-10 text-center">
              <p className="font-semibold text-ink">No expenses match these filters</p>
              <Button variant="secondary" size="sm" className="mt-3" onClick={clearFilters}>
                Clear filters
              </Button>
            </div>
          ) : (
            <div className="space-y-6">
              {groups.map(([date, items]) => {
                const day = tripDayNumber(date, data.startDate, data.endDate);
                const paidSum = items.filter((e) => e.status === "paid").reduce((s, e) => s + e.amountMinor, 0);
                const plannedSum = items.filter((e) => e.status === "planned").reduce((s, e) => s + e.amountMinor, 0);
                return (
                  <section key={date} aria-label={formatDay(date, { weekday: "long", day: "numeric", month: "long" })}>
                    <div className="mb-2 flex items-baseline justify-between gap-3 px-1">
                      <h3 className="text-sm font-semibold text-ink">
                        {formatDay(date, { weekday: "long", day: "numeric", month: "short" })}
                        {day && <span className="ml-2 font-medium text-ink-muted">Day {day}</span>}
                      </h3>
                      <p className="text-sm tabular-nums text-ink-muted">
                        {paidSum > 0 && formatMinor(paidSum, data.currency)}
                        {paidSum > 0 && plannedSum > 0 && " · "}
                        {plannedSum > 0 && <span className="text-amber-700">{formatMinor(plannedSum, data.currency)} planned</span>}
                      </p>
                    </div>
                    <ul className="space-y-3">
                      {items.map((e) => (
                        <ExpenseCard
                          key={e.id}
                          e={e}
                          data={data}
                          person={person}
                          busy={busy === e.id}
                          canChange={canChange(e)}
                          onEdit={() => open({ mode: "edit", expense: e })}
                          onDelete={() => setConfirmDelete(e)}
                          onStatus={(s) => run(e.id, () => api.setStatus(e.id, s))}
                        />
                      ))}
                    </ul>
                  </section>
                );
              })}
            </div>
          )}
        </>
      )}

      <Modal
        open={dialog !== null}
        onClose={() => busy !== "dialog" && setDialog(null)}
        title={dialog?.mode === "edit" ? "Edit expense" : dialog?.status === "planned" ? "Add a planned expense" : "Add expense"}
        description={
          dialog?.mode === "add"
            ? "People who weren't on the trip on this date are left out automatically."
            : dialog?.mode === "edit"
              ? "Saving replaces this expense's split with the one below."
              : undefined
        }
      >
        {dialog && (
          <ExpenseForm
            key={dialog.mode === "edit" ? dialog.expense.id : `add-${dialog.status}`}
            board={data}
            initial={dialog.mode === "edit" ? dialog.expense : null}
            initialStatus={dialog.mode === "add" ? dialog.status : undefined}
            onSubmit={submit}
            onCancel={() => setDialog(null)}
            pending={busy === "dialog"}
            serverError={dialogError}
          />
        )}
      </Modal>

      <Modal open={confirmDelete !== null} onClose={() => setConfirmDelete(null)} title="Delete this expense?" size="sm">
        {confirmDelete && (
          <div className="space-y-4">
            <p className="text-sm text-ink-soft">
              <span className="font-semibold text-ink">{confirmDelete.title}</span> ({formatMinor(confirmDelete.amountMinor, data.currency)}) and its
              split between {confirmDelete.shares.length} {confirmDelete.shares.length === 1 ? "person" : "people"} will be removed for everyone.
              This can&apos;t be undone.
            </p>
            <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <Button variant="ghost" onClick={() => setConfirmDelete(null)}>
                Keep it
              </Button>
              <Button
                className="bg-rose-600 hover:bg-rose-700 focus-visible:outline-rose-600"
                onClick={() => {
                  const e = confirmDelete;
                  setConfirmDelete(null);
                  run(e.id, () => api.remove(e.id));
                }}
              >
                <Trash2 className="size-4" /> Delete expense
              </Button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}

function SummaryTile({
  icon: Icon,
  label,
  value,
  hint,
  tone = "brand",
}: {
  icon: typeof Wallet;
  label: string;
  value: string;
  hint: string;
  tone?: "brand" | "amber" | "ocean" | "coral";
}) {
  return (
    <Card className="p-4 sm:p-5">
      <div className="flex items-center justify-between gap-2">
        <p className="truncate text-sm font-medium text-ink-muted">{label}</p>
        <span
          className={cn(
            "flex size-8 shrink-0 items-center justify-center rounded-lg",
            { brand: "bg-brand-50 text-brand-700", amber: "bg-sun-50 text-sun-800", ocean: "bg-ocean-50 text-ocean-600", coral: "bg-coral-50 text-coral-600" }[tone],
          )}
        >
          <Icon className="size-4" />
        </span>
      </div>
      <p className="mt-2 truncate text-xl font-bold tracking-tight text-ink tabular-nums sm:text-2xl">{value}</p>
      <p className="mt-0.5 truncate text-xs text-ink-muted">{hint}</p>
    </Card>
  );
}

function ExpenseCard({
  e,
  data,
  person,
  busy,
  canChange,
  onEdit,
  onDelete,
  onStatus,
}: {
  e: ExpenseRecord;
  data: ExpenseBoardData;
  person: (id: string) => ExpensePerson;
  busy: boolean;
  canChange: boolean;
  onEdit: () => void;
  onDelete: () => void;
  onStatus: (s: ExpenseStatus) => void;
}) {
  const payer = person(e.paidBy);
  const payerShare = e.shares.find((s) => s.userId === e.paidBy)?.shareMinor ?? 0;
  const owedToPayer = e.amountMinor - payerShare;
  const conflicts = membershipConflicts(e, data.memberships, data.timeZone);
  const planned = e.status === "planned";

  return (
    <li>
      <Card className={cn("relative overflow-hidden p-4 sm:p-5", planned && "border-dashed border-amber-300 bg-amber-50/30", busy && "opacity-60")}>
        <div className="flex items-start gap-3">
          <CategoryIcon category={e.category} />
          <div className="min-w-0 flex-1">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <h4 className="flex flex-wrap items-center gap-2 font-semibold text-ink">
                  <span className="min-w-0 break-words">{e.title}</span>
                  {planned && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 text-xs font-semibold text-amber-800 ring-1 ring-inset ring-amber-200">
                      <CalendarClock className="size-3" /> Planned · not paid
                    </span>
                  )}
                  {e.kind && e.kind !== "standard" && (
                    <span
                      className={cn(
                        "inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-semibold ring-1 ring-inset",
                        e.kind === "compulsory" ? "bg-orange-50 text-orange-800 ring-orange-200" : "bg-sky-50 text-sky-800 ring-sky-200",
                      )}
                      title="Confirmed from a group request: participants and shares are locked to what people accepted."
                    >
                      <Lock className="size-3" /> {e.kind === "compulsory" ? "Compulsory" : "Optional"}
                    </span>
                  )}
                </h4>
                <p className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-sm text-ink-muted">
                  <span>{CATEGORY_LABELS[e.category]}</span>
                  {e.expenseTime && (
                    <span className="inline-flex items-center gap-1">
                      <Clock className="size-3.5" />
                      {formatClock(e.expenseTime)}
                    </span>
                  )}
                  <span>{e.splitType === "equal" ? "Split equally" : "Exact amounts"}</span>
                </p>
              </div>
              <div className="shrink-0 text-right">
                <p className={cn("text-lg font-bold tabular-nums", planned ? "text-amber-800" : "text-ink")}>{formatMinor(e.amountMinor, e.currency)}</p>
              </div>
            </div>

            {/* Who paid */}
            <div className="mt-3 flex flex-wrap items-center gap-2 text-sm">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-brand-50 py-0.5 pl-0.5 pr-2.5 font-semibold text-brand-800 ring-1 ring-inset ring-brand-200">
                <PersonAvatar person={payer} size="xs" className="ring-0" />
                {payer.isYou ? "You" : payer.name} {planned ? "will pay" : "paid"}
              </span>
              {owedToPayer > 0 && (
                <span className="text-ink-muted">
                  {payer.isYou ? "you get back" : "gets back"} {formatMinor(owedToPayer, e.currency)} from the others
                </span>
              )}
            </div>

            {/* Shares */}
            <ul className="mt-3 flex flex-wrap gap-1.5" aria-label="Shares">
              {e.shares.map((s) => {
                const p = person(s.userId);
                return (
                  <li
                    key={s.userId}
                    className={cn(
                      "inline-flex items-center gap-1.5 rounded-full border py-0.5 pl-0.5 pr-2.5 text-sm",
                      s.userId === e.paidBy ? "border-brand-200 bg-brand-50/60" : "border-line bg-surface",
                    )}
                    title={s.explicitlyIncluded ? "Included by an admin although they weren't on the trip at this time" : undefined}
                  >
                    <PersonAvatar person={p} size="xs" className="ring-0" />
                    <span className="font-medium text-ink">{p.isYou ? "You" : p.name}</span>
                    <span className="tabular-nums text-ink-soft">{formatMinor(s.shareMinor, e.currency)}</span>
                    {s.explicitlyIncluded && <ShieldCheck className="size-3.5 text-amber-600" aria-label="admin override" />}
                  </li>
                );
              })}
            </ul>

            {e.notes && <p className="mt-3 whitespace-pre-line break-words text-sm text-ink-soft">{e.notes}</p>}

            {conflicts.length > 0 && (
              <p className="mt-3 flex items-start gap-2 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-900">
                <AlertTriangle className="mt-px size-3.5 shrink-0" />
                <span>
                  {conflicts.map((id) => person(id).name).join(", ")} {conflicts.length === 1 ? "isn't" : "aren't"} on the trip on this date any more but{" "}
                  {conflicts.length === 1 ? "is" : "are"} still in this split. Shares are never changed automatically. Edit the expense if that&apos;s
                  wrong.
                </span>
              </p>
            )}

            {canChange && (
              <div className="mt-3 flex flex-wrap items-center gap-1 border-t border-line pt-3">
                {busy ? (
                  <span className="inline-flex items-center gap-2 text-sm text-ink-muted">
                    <Loader2 className="size-4 animate-spin" /> Saving…
                  </span>
                ) : (
                  <>
                    {planned ? (
                      <Button size="sm" variant="secondary" onClick={() => onStatus("paid")}>
                        <CheckCircle2 className="size-4 text-brand-600" /> Mark as paid
                      </Button>
                    ) : (
                      <Button size="sm" variant="ghost" onClick={() => onStatus("planned")} title="Move back to planned">
                        <Undo2 className="size-4" /> Unmark paid
                      </Button>
                    )}
                    {!e.requestId && (
                      <Button size="sm" variant="ghost" onClick={onEdit} aria-label={`Edit ${e.title}`}>
                        <Pencil className="size-4" /> Edit
                      </Button>
                    )}
                    <Button size="sm" variant="ghost" onClick={onDelete} aria-label={`Delete ${e.title}`} className="text-rose-700 hover:bg-rose-50 hover:text-rose-800">
                      <Trash2 className="size-4" /> Delete
                    </Button>
                  </>
                )}
              </div>
            )}
          </div>
        </div>
      </Card>
    </li>
  );
}
