"use client";

import { useState, useTransition } from "react";
import { AlertTriangle, Check, CheckCircle2, Clock, Hourglass, Loader2, Lock, Plus, Send, Sparkles, X, XCircle } from "lucide-react";
import type { ExpenseCategoryDb, ExpenseStatusDb } from "@/lib/supabase/database.types";
import type { ExpenseRequestView } from "@/lib/data/group";
import { CATEGORIES, CATEGORY_LABELS, minorDigits, parseAmountToMinor } from "@/lib/expenses/engine";
import { formatMinor } from "@/lib/expenses/money";
import { cancelExpenseRequest, confirmExpenseRequest, createExpenseRequest, respondExpenseRequest } from "@/lib/actions/group";
import { cn } from "@/lib/format";
import { Card, CardHeader } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Field, Input, Select } from "@/components/ui/field";
import { Modal } from "@/components/ui/modal";
import { LocalTime } from "@/components/ui/local-time";

export interface RequestMember {
  userId: string;
  name: string;
  avatarClass: string;
}

interface Props {
  tripId: string;
  currency: string;
  /** Active members (who requests can be sent to). */
  members: RequestMember[];
  /** Everyone who ever was on the trip, for names. */
  names: Record<string, string>;
  me: string;
  isLeader: boolean;
  leaderName: string;
  canEdit: boolean;
  requests: ExpenseRequestView[];
  budget: { total: number; used: number } | null;
}

const textarea =
  "block w-full rounded-xl border border-line bg-surface px-3.5 py-2.5 text-[15px] text-ink shadow-sm placeholder:text-ink-muted/70 focus:border-ocean-500 focus:outline-none focus:ring-4 focus:ring-ocean-100";

/** Equal split exactly as the database does it: floor each, leftover paise one each in user-id order. */
function equalShares(amount: number, ids: string[]) {
  const sorted = [...ids].sort();
  const n = sorted.length;
  if (!n) return {};
  const base = Math.floor(amount / n);
  const rem = amount - base * n;
  return Object.fromEntries(sorted.map((id, i) => [id, base + (i < rem ? 1 : 0)])) as Record<string, number>;
}

export function ExpenseRequestsPanel(p: Props) {
  const [creating, setCreating] = useState(false);
  const compulsory = p.requests.filter((r) => r.kind === "compulsory");
  const optional = p.requests.filter((r) => r.kind === "optional");
  const waitingOnMe = p.requests.filter((r) => r.status === "open" && r.responses.some((x) => x.user_id === p.me && x.status === "pending"));

  if (!p.isLeader && p.requests.length === 0) return null;

  return (
    <section id="requests" className="space-y-4" aria-labelledby="requests-heading">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 id="requests-heading" className="text-xl font-extrabold tracking-tight text-ink">Group expense requests</h2>
          <p className="mt-0.5 max-w-2xl text-sm text-ink-muted">
            The Team Leader ({p.leaderName}) proposes <strong className="font-semibold text-ink-soft">compulsory</strong> and{" "}
            <strong className="font-semibold text-ink-soft">optional</strong> costs. Nobody is charged until they accept; only accepted
            shares become an expense when the leader confirms.
          </p>
        </div>
        {p.isLeader && p.canEdit && (
          <Button onClick={() => setCreating(true)}>
            <Plus className="size-4" /> Propose an expense
          </Button>
        )}
      </div>

      {waitingOnMe.length > 0 && (
        <div className="flex items-center gap-2 rounded-xl border border-sun-200 bg-sun-50 px-4 py-2.5 text-sm font-semibold text-sun-800" role="status">
          <Hourglass className="size-4 shrink-0" /> {waitingOnMe.length === 1 ? "1 request is" : `${waitingOnMe.length} requests are`} waiting for your answer.
        </div>
      )}

      {p.requests.length === 0 ? (
        <p className="rounded-[var(--radius-card)] border border-dashed border-line-strong bg-surface/70 px-5 py-4 text-sm text-ink-muted">
          No requests yet. Propose a <strong className="font-semibold text-ink-soft">compulsory</strong> cost (like the stay) or an{" "}
          <strong className="font-semibold text-ink-soft">optional</strong> extra (like a boat ride) and each member accepts or declines.
        </p>
      ) : (
        <div className={`grid gap-4 [&>*]:min-w-0 ${compulsory.length && optional.length ? "xl:grid-cols-2" : ""}`}>
          {compulsory.length > 0 && <RequestGroup {...p} title="Compulsory" hint="Group costs like stays and transport" items={compulsory} />}
          {optional.length > 0 && <RequestGroup {...p} title="Optional" hint="Extras each person can opt into" items={optional} />}
        </div>
      )}

      {creating && <CreateRequestModal {...p} onClose={() => setCreating(false)} />}
    </section>
  );
}

function RequestGroup({ title, hint, items: requests, ...p }: Props & { title: string; hint: string; items: ExpenseRequestView[] }) {
  return (
    <Card>
      <CardHeader title={`${title} (${requests.length})`} description={hint} />
      <div className="p-3 sm:p-4">
        {requests.length === 0 ? (
          <p className="px-2 py-3 text-sm text-ink-muted">No {title.toLowerCase()} requests yet.</p>
        ) : (
          <ul className="space-y-3">
            {requests.map((r) => (
              <RequestCard key={r.id} r={r} {...p} />
            ))}
          </ul>
        )}
      </div>
    </Card>
  );
}

const STATUS_TONE = {
  open: "bg-ocean-50 text-ocean-700 ring-ocean-200",
  confirmed: "bg-brand-50 text-brand-700 ring-brand-200",
  cancelled: "bg-ink/5 text-ink-muted ring-ink/10",
} as const;

function RequestCard({ r, ...p }: Props & { r: ExpenseRequestView }) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  const mine = r.responses.find((x) => x.user_id === p.me);
  const accepted = r.responses.filter((x) => x.status === "accepted");
  const acceptedTotal = accepted.reduce((s, x) => s + x.proposed_share, 0);
  // Captured once per mount (the page refreshes after every change); the server enforces deadlines anyway.
  const [now] = useState(() => Date.now());
  const expired = !!r.deadline && new Date(r.deadline).getTime() < now;
  const name = (id: string | null) => (id ? (p.names[id] ?? "A former member") : "");
  const act = (fn: () => Promise<{ ok: boolean; error?: string }>) =>
    start(async () => {
      setError(null);
      const res = await fn();
      if (!res.ok) setError(res.error ?? "Something went wrong.");
    });

  return (
    <li id={`request-${r.id}`} className="scroll-mt-24 rounded-xl border border-line bg-surface p-4 target:ring-2 target:ring-brand-400">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-1.5">
            <h3 className="break-words font-semibold text-ink">{r.title}</h3>
            <span className={cn("inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-semibold capitalize ring-1 ring-inset", STATUS_TONE[r.status])}>
              {r.status === "confirmed" && <Lock className="size-3" />}
              {r.status === "open" && expired ? "deadline passed" : r.status}
            </span>
          </div>
          <p className="mt-0.5 text-sm text-ink-muted">
            {CATEGORY_LABELS[r.category as keyof typeof CATEGORY_LABELS] ?? r.category} · {new Date(`${r.expense_date}T00:00`).toLocaleDateString("en-IN", { day: "numeric", month: "short" })}
            {" · "}
            {r.split_type === "equal" ? "split equally" : "exact shares"}
            {r.deadline && (
              <>
                {" · "}
                <span className={cn(expired && r.status === "open" && "font-semibold text-rose-700")}>
                  respond by <LocalTime iso={r.deadline} />
                </span>
              </>
            )}
          </p>
          {r.description && <p className="mt-1.5 whitespace-pre-line break-words text-sm text-ink-soft">{r.description}</p>}
        </div>
        <div className="text-right">
          <p className="text-lg font-bold tabular-nums text-ink">{formatMinor(r.amount, r.currency)}</p>
          <p className="text-xs text-ink-muted">proposed total</p>
        </div>
      </div>

      {r.prepaid_by && (
        <p className="mt-2 rounded-lg bg-canvas px-3 py-1.5 text-xs text-ink-soft">
          <strong className="font-semibold">Payment record:</strong> {name(r.prepaid_by)} has already paid the booking. Contributions below are what each person owes back. They
          only count once accepted and confirmed.
        </p>
      )}

      {/* Responses */}
      <ul className="mt-3 flex flex-wrap gap-1.5" aria-label="Responses">
        {r.responses
          .slice()
          .sort((a, b) => name(a.user_id).localeCompare(name(b.user_id)))
          .map((x) => (
            <li
              key={x.user_id}
              className={cn(
                "inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-medium ring-1 ring-inset",
                x.status === "accepted" && "bg-brand-50 text-brand-800 ring-brand-200",
                x.status === "declined" && "bg-rose-50 text-rose-800 ring-rose-200",
                x.status === "pending" && "bg-canvas text-ink-soft ring-line",
              )}
            >
              {x.status === "accepted" ? <Check className="size-3" /> : x.status === "declined" ? <X className="size-3" /> : <Clock className="size-3" />}
              {name(x.user_id)}
              {x.user_id === p.me && " (you)"} · {formatMinor(x.proposed_share, r.currency)}
              <span className="sr-only">: {x.status}</span>
            </li>
          ))}
      </ul>
      <p className="mt-2 text-xs text-ink-muted">
        {accepted.length} accepted ({formatMinor(acceptedTotal, r.currency)}) · {r.responses.filter((x) => x.status === "declined").length} declined ·{" "}
        {r.responses.filter((x) => x.status === "pending").length} pending
      </p>

      {/* Member action */}
      {r.status === "open" && mine?.status === "pending" && !expired && (
        <div className="mt-3 flex flex-wrap items-center gap-2 rounded-xl bg-amber-50/70 p-3">
          <p className="mr-auto text-sm text-amber-900">
            Your share: <strong className="tabular-nums">{formatMinor(mine.proposed_share, r.currency)}</strong>
            {r.kind === "compulsory" ? ". This is a group cost; accepting confirms you agree to pay it." : ". Join in only if you want to."}
          </p>
          <Button size="sm" disabled={pending} onClick={() => act(() => respondExpenseRequest(r.id, true, ""))}>
            {pending ? <Loader2 className="size-4 animate-spin" /> : <CheckCircle2 className="size-4" />} Accept
          </Button>
          <Button size="sm" variant="secondary" disabled={pending} onClick={() => act(() => respondExpenseRequest(r.id, false, ""))}>
            <XCircle className="size-4" /> Decline
          </Button>
        </div>
      )}
      {mine && mine.status !== "pending" && r.status === "open" && (
        <p className="mt-2 text-xs font-medium text-ink-soft">You {mine.status} this request.</p>
      )}

      {r.status === "confirmed" && (
        <p className="mt-2 text-xs text-ink-soft">
          <Lock className="mr-1 inline size-3 align-[-1px]" />
          Confirmed{r.confirmed_at && <> on <LocalTime iso={r.confirmed_at} /></>}. Only the people who accepted are charged, each exactly their accepted share. It appears in the expense list below and is locked against edits.
        </p>
      )}
      {r.status === "cancelled" && (
        <p className="mt-2 text-xs text-ink-muted">Cancelled{r.cancel_reason ? `: ${r.cancel_reason}` : ""}. Nobody is charged.</p>
      )}

      {/* Leader actions */}
      {p.isLeader && p.canEdit && r.status === "open" && (
        <div className="mt-3 flex flex-wrap gap-2 border-t border-line pt-3">
          <Button size="sm" disabled={pending || accepted.length === 0} onClick={() => setConfirming(true)}>
            <Lock className="size-4" /> Confirm {accepted.length > 0 ? `${accepted.length} accepted` : "(nobody accepted yet)"}
          </Button>
          <Button
            size="sm"
            variant="ghost"
            disabled={pending}
            onClick={() => {
              const reason = window.prompt(`Cancel "${r.title}"? Nobody will be charged. Optional reason:`);
              if (reason !== null) act(() => cancelExpenseRequest(r.id, reason));
            }}
          >
            Cancel request
          </Button>
        </div>
      )}
      {error && (
        <p className="mt-2 text-sm font-medium text-rose-700" role="alert">
          {error}
        </p>
      )}
      {confirming && (
        <ConfirmModal r={r} acceptedTotal={acceptedTotal} pendingCount={r.responses.filter((x) => x.status === "pending").length} {...p} onClose={() => setConfirming(false)} />
      )}
    </li>
  );
}

function ConfirmModal({ r, acceptedTotal, pendingCount, onClose, ...p }: Props & { r: ExpenseRequestView; acceptedTotal: number; pendingCount: number; onClose: () => void }) {
  const [paidBy, setPaidBy] = useState(r.prepaid_by ?? p.me);
  const [status, setStatus] = useState<ExpenseStatusDb>(r.prepaid_by ? "paid" : "planned");
  const [over, setOver] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const willExceed = p.budget && p.budget.used + acceptedTotal > p.budget.total;

  const submit = (allowOver: boolean) =>
    start(async () => {
      setError(null);
      const res = await confirmExpenseRequest(r.id, paidBy, status, allowOver);
      if (res.ok) onClose();
      else if ("overBudget" in res && res.overBudget) setOver(res.error);
      else setError(res.error);
    });

  return (
    <Modal open onClose={onClose} title={`Confirm "${r.title}"`} description="This creates the expense with the accepted shares and locks them.">
      <div className="space-y-4">
        <div className="rounded-xl bg-canvas p-3 text-sm">
          <p>
            Total charged: <strong className="tabular-nums">{formatMinor(acceptedTotal, r.currency)}</strong>{" "}
            {acceptedTotal !== r.amount && <span className="text-ink-muted">(proposed {formatMinor(r.amount, r.currency)})</span>}
          </p>
          {pendingCount > 0 && (
            <p className="mt-1 text-amber-800">
              {pendingCount} {pendingCount === 1 ? "person hasn't" : "people haven't"} answered. They will <strong>not</strong> be included, and can&apos;t join this expense later.
            </p>
          )}
        </div>
        <Field label="Who paid (or will pay) the booking?" htmlFor="c-paid">
          <Select id="c-paid" value={paidBy} onChange={(e) => setPaidBy(e.target.value)}>
            {p.members.map((m) => (
              <option key={m.userId} value={m.userId}>
                {m.name}
                {m.userId === p.me ? " (you)" : ""}
              </option>
            ))}
          </Select>
        </Field>
        <fieldset>
          <legend className="text-sm font-semibold text-ink">Payment status</legend>
          <div className="mt-1.5 grid grid-cols-2 gap-2">
            {(["planned", "paid"] as const).map((s) => (
              <label key={s} className={cn("cursor-pointer rounded-xl border px-3 py-2 text-sm", status === s ? "border-brand-500 bg-brand-50 font-semibold" : "border-line")}>
                <input type="radio" name="c-status" className="sr-only" checked={status === s} onChange={() => setStatus(s)} />
                {s === "paid" ? "Already paid" : "Committed, not paid yet"}
              </label>
            ))}
          </div>
          <p className="mt-1.5 text-xs text-ink-muted">
            &ldquo;Committed&rdquo; counts toward the budget now and enters balances once marked paid.
          </p>
        </fieldset>
        {willExceed && !over && (
          <p className="flex gap-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
            <AlertTriangle className="mt-0.5 size-4 shrink-0" /> This will take the trip over its budget.
          </p>
        )}
        {over && (
          <div className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-900" role="alert">
            <p className="font-semibold">Over budget</p>
            <p className="mt-0.5">{over.replace(/(\d{3,})/g, (d) => formatMinor(Number(d), r.currency))}</p>
          </div>
        )}
        {error && (
          <p className="text-sm font-medium text-rose-700" role="alert">
            {error}
          </p>
        )}
        <div className="flex flex-wrap justify-end gap-2">
          <Button variant="secondary" onClick={onClose}>
            Back
          </Button>
          {over ? (
            <Button disabled={pending} onClick={() => submit(true)}>
              {pending && <Loader2 className="size-4 animate-spin" />} Confirm anyway (over budget)
            </Button>
          ) : (
            <Button disabled={pending} onClick={() => submit(false)}>
              {pending && <Loader2 className="size-4 animate-spin" />} Confirm expense
            </Button>
          )}
        </div>
      </div>
    </Modal>
  );
}

function CreateRequestModal({ onClose, ...p }: Props & { onClose: () => void }) {
  const digits = minorDigits(p.currency);
  const today = new Date().toISOString().slice(0, 10);
  const [kind, setKind] = useState<"compulsory" | "optional">("optional");
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [amount, setAmount] = useState("");
  const [category, setCategory] = useState<ExpenseCategoryDb>("activities");
  const [date, setDate] = useState(today);
  const [splitType, setSplitType] = useState<"equal" | "exact">("equal");
  const [who, setWho] = useState<string[]>(p.members.map((m) => m.userId));
  const [exact, setExact] = useState<Record<string, string>>({});
  const [deadline, setDeadline] = useState("");
  const [prepaid, setPrepaid] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const parsedAmount = parseAmountToMinor(amount, digits);
  const amountMinor = parsedAmount.ok ? parsedAmount.value : null;
  const preview = amountMinor && splitType === "equal" ? equalShares(amountMinor, who) : null;
  const exactMinor = Object.fromEntries(who.map((id) => {
    const r = parseAmountToMinor(exact[id] ?? "", digits);
    return [id, r.ok ? r.value : 0];
  })) as Record<string, number>;
  const exactSum = Object.values(exactMinor).reduce((a, b) => a + b, 0);

  const submit = () =>
    start(async () => {
      setError(null);
      if (!amountMinor) return setError("Enter an amount greater than zero.");
      const res = await createExpenseRequest(p.tripId, {
        kind,
        title,
        description,
        amount: amountMinor,
        category,
        date,
        splitType,
        recipients: who.map((userId) => (splitType === "exact" ? { userId, share: exactMinor[userId] } : { userId })),
        deadline: kind === "optional" && deadline ? new Date(deadline).toISOString() : null,
        prepaidBy: prepaid || null,
      });
      if (res.ok) onClose();
      else setError(res.error);
    });

  return (
    <Modal open onClose={onClose} title="Propose a group expense" description="Selected members get a request to accept or decline. Nobody is charged until you confirm.">
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        <fieldset>
          <legend className="text-sm font-semibold text-ink">Type</legend>
          <div className="mt-1.5 grid grid-cols-2 gap-2">
            {(
              [
                ["compulsory", "Compulsory", "Hotel, group transport, pre-booked stay"],
                ["optional", "Optional", "Extra sightseeing, activities, meals"],
              ] as const
            ).map(([v, label, sub]) => (
              <label key={v} className={cn("cursor-pointer rounded-xl border p-3", kind === v ? "border-brand-500 bg-brand-50" : "border-line")}>
                <input type="radio" name="kind" className="sr-only" checked={kind === v} onChange={() => setKind(v)} />
                <span className="block text-sm font-semibold text-ink">{label}</span>
                <span className="block text-xs text-ink-muted">{sub}</span>
              </label>
            ))}
          </div>
          {kind === "compulsory" && (
            <p className="mt-1.5 text-xs text-ink-muted">Even compulsory costs need each person&apos;s consent before they are charged. Nothing is added to existing members automatically.</p>
          )}
        </fieldset>
        <Field label="Title" htmlFor="r-title">
          <Input id="r-title" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={120} required placeholder="e.g. Houseboat night" />
        </Field>
        <Field label="Description (optional)" htmlFor="r-desc">
          <textarea id="r-desc" className={textarea} rows={2} maxLength={1000} value={description} onChange={(e) => setDescription(e.target.value)} />
        </Field>
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label={`Total amount (${p.currency})`} htmlFor="r-amount">
            <Input id="r-amount" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} required placeholder="0.00" />
          </Field>
          <Field label="Category" htmlFor="r-cat">
            <Select id="r-cat" value={category} onChange={(e) => setCategory(e.target.value as ExpenseCategoryDb)}>
              {CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {CATEGORY_LABELS[c]}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Date" htmlFor="r-date">
            <Input id="r-date" type="date" value={date} onChange={(e) => setDate(e.target.value)} required />
          </Field>
        </div>
        {kind === "optional" && (
          <Field label="Respond by (optional)" htmlFor="r-deadline" hint="After this, nobody can accept or decline.">
            <Input id="r-deadline" type="datetime-local" value={deadline} onChange={(e) => setDeadline(e.target.value)} />
          </Field>
        )}
        <Field label="Already paid by (optional)" htmlFor="r-prepaid" hint="Records who paid the booking. Contributions only count once accepted and confirmed.">
          <Select id="r-prepaid" value={prepaid} onChange={(e) => setPrepaid(e.target.value)}>
            <option value="">Not paid yet</option>
            {p.members.map((m) => (
              <option key={m.userId} value={m.userId}>
                {m.name}
              </option>
            ))}
          </Select>
        </Field>
        <fieldset>
          <legend className="text-sm font-semibold text-ink">Send to and split</legend>
          <div className="mt-1.5 grid grid-cols-2 gap-2">
            {(["equal", "exact"] as const).map((s) => (
              <label key={s} className={cn("cursor-pointer rounded-xl border px-3 py-2 text-sm", splitType === s ? "border-brand-500 bg-brand-50 font-semibold" : "border-line")}>
                <input type="radio" name="split" className="sr-only" checked={splitType === s} onChange={() => setSplitType(s)} />
                {s === "equal" ? "Split equally" : "Exact amounts"}
              </label>
            ))}
          </div>
          <ul className="mt-2 divide-y divide-line rounded-xl border border-line">
            {p.members.map((m) => {
              const on = who.includes(m.userId);
              return (
                <li key={m.userId} className="flex items-center gap-3 px-3 py-2">
                  <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-2 text-sm">
                    <input
                      type="checkbox"
                      className="size-4 accent-coral-600"
                      checked={on}
                      onChange={(e) => setWho((w) => (e.target.checked ? [...w, m.userId] : w.filter((x) => x !== m.userId)))}
                    />
                    <span className="truncate">
                      {m.name}
                      {m.userId === p.me && " (you)"}
                    </span>
                  </label>
                  {on && splitType === "equal" && preview && <span className="text-sm tabular-nums text-ink-soft">{formatMinor(preview[m.userId] ?? 0, p.currency)}</span>}
                  {on && splitType === "exact" && (
                    <Input
                      aria-label={`${m.name}'s share`}
                      className="w-28 py-1.5 text-right"
                      inputMode="decimal"
                      value={exact[m.userId] ?? ""}
                      onChange={(e) => setExact((x) => ({ ...x, [m.userId]: e.target.value }))}
                      placeholder="0.00"
                    />
                  )}
                </li>
              );
            })}
          </ul>
          {splitType === "exact" && amountMinor !== null && (
            <p className={cn("mt-1.5 text-xs font-medium", exactSum === amountMinor ? "text-brand-700" : "text-amber-800")}>
              Shares add up to {formatMinor(exactSum, p.currency)} of {formatMinor(amountMinor, p.currency)}
              {exactSum === amountMinor ? " ✓" : ""}
            </p>
          )}
          {who.includes(p.me) && <p className="mt-1.5 text-xs text-ink-muted">Your own share is marked as accepted automatically.</p>}
        </fieldset>
        {p.budget && amountMinor !== null && p.budget.used + amountMinor > p.budget.total && (
          <p className="flex gap-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
            <AlertTriangle className="mt-0.5 size-4 shrink-0" />
            If everyone accepts, this would take the trip over budget ({formatMinor(p.budget.total - p.budget.used, p.currency)} left). You&apos;ll be asked to confirm when you confirm it.
          </p>
        )}
        {error && (
          <p className="text-sm font-medium text-rose-700" role="alert">
            {error}
          </p>
        )}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" disabled={pending || who.length === 0}>
            {pending ? <Loader2 className="size-4 animate-spin" /> : <Send className="size-4" />} Send request{who.filter((w) => w !== p.me).length === 1 ? "" : "s"}
          </Button>
        </div>
      </form>
    </Modal>
  );
}

export function KindBadge({ kind }: { kind: "standard" | "compulsory" | "optional" | undefined }) {
  if (!kind || kind === "standard") return null;
  return (
    <Badge tone={kind === "compulsory" ? "amber" : "brand"}>
      <Sparkles className="size-3" /> {kind === "compulsory" ? "Compulsory" : "Optional"}
    </Badge>
  );
}
