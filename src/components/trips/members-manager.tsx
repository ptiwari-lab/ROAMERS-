"use client";

import { useState, useTransition } from "react";
import { Crown, LogOut, MoreHorizontal, UserMinus } from "lucide-react";
import type { TripMemberView } from "@/lib/data/queries";
import { markMemberLeft, setMemberRole } from "@/lib/actions/trips";
import { cn, initials } from "@/lib/format";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { LocalTime } from "@/components/ui/local-time";
import { formatMinor } from "@/lib/expenses/money";

export interface MemberMoney {
  paidMinor: number;
  consumedMinor: number;
  netMinor: number;
}

/** Paid / consumed / net for one member, from saved PAID expenses (same numbers as Balances). */
function MoneyRow({ money, currency }: { money?: MemberMoney; currency: string }) {
  if (!money) return null;
  const net = money.netMinor;
  return (
    <dl className="mt-2 flex flex-wrap gap-1.5 text-xs">
      <div className="flex items-baseline gap-1 whitespace-nowrap rounded-lg bg-canvas px-2 py-1">
        <dt className="text-ink-muted">Paid</dt>
        <dd className="font-semibold tabular-nums text-ink">{formatMinor(money.paidMinor, currency)}</dd>
      </div>
      <div className="flex items-baseline gap-1 whitespace-nowrap rounded-lg bg-canvas px-2 py-1">
        <dt className="text-ink-muted">Consumed</dt>
        <dd className="font-semibold tabular-nums text-ink">{formatMinor(money.consumedMinor, currency)}</dd>
      </div>
      <div className="flex items-baseline gap-1 whitespace-nowrap rounded-lg bg-canvas px-2 py-1">
        <dt className="text-ink-muted" title={net > 0 ? "Gets back" : net < 0 ? "Owes" : "Settled"}>
          Net <span className="sr-only">{net > 0 ? "(gets back)" : net < 0 ? "(owes)" : "(settled)"}</span>
        </dt>
        <dd className={cn("font-bold tabular-nums", net > 0 ? "text-brand-700" : net < 0 ? "text-amber-700" : "text-ink-muted")}>
          {net > 0 ? "+" : net < 0 ? "−" : ""}
          {formatMinor(Math.abs(net), currency)}
        </dd>
      </div>
    </dl>
  );
}

function MemberAvatar({ m }: { m: TripMemberView }) {
  return (
    <span className={cn("inline-flex size-10 shrink-0 items-center justify-center rounded-full text-sm font-bold", m.avatarClass)}>
      {initials(m.name)}
    </span>
  );
}

export function MembersManager({
  members,
  isAdmin,
  money,
  currency = "INR",
  leaderId = null,
}: {
  members: TripMemberView[];
  isAdmin: boolean;
  /** Team Leader (shown as its own badge; separate from Admin). */
  leaderId?: string | null;
  /** Per userId; omitted when expenses aren't available. */
  money?: Record<string, MemberMoney>;
  currency?: string;
}) {
  const active = members.filter((m) => m.status === "active");
  const past = members.filter((m) => m.status === "left");
  const adminCount = active.filter((m) => m.role === "admin").length;
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [openMenu, setOpenMenu] = useState<string | null>(null);
  const [, startTransition] = useTransition();

  const run = (id: string, fn: () => Promise<{ ok: boolean; error?: string }>) => {
    setError(null);
    setOpenMenu(null);
    setBusyId(id);
    startTransition(async () => {
      const res = await fn();
      if (!res.ok) setError(res.error ?? "Something went wrong.");
      setBusyId(null);
    });
  };

  return (
    <div className="space-y-6">
      <Card>
        <div className="flex items-center justify-between border-b border-line px-5 py-4 sm:px-6">
          <div>
            <h2 className="font-semibold text-ink">Active members</h2>
            <p className="text-sm text-ink-muted">
              {active.length} {active.length === 1 ? "person" : "people"} · {adminCount} admin{adminCount === 1 ? "" : "s"}
            </p>
          </div>
        </div>
        {error && <p className="border-b border-line bg-rose-50 px-6 py-3 text-sm text-rose-700">{error}</p>}
        <ul className="divide-y divide-line">
          {active.map((m) => {
            const lastAdmin = m.role === "admin" && adminCount <= 1;
            return (
              <li key={m.id} className={cn("flex items-start gap-3 px-5 py-4 sm:px-6", busyId === m.id && "opacity-50")}>
                <MemberAvatar m={m} />
                <div className="min-w-0 flex-1">
                  <p className="flex flex-wrap items-center gap-2 font-semibold text-ink">
                    {m.name}
                    {m.isYou && <span className="text-xs font-medium text-ink-muted">(you)</span>}
                    {m.userId === leaderId && m.status === "active" && (
                      <Badge tone="amber">
                        <Crown className="size-3" /> Team Leader
                      </Badge>
                    )}
                    {m.role === "admin" ? (
                      <Badge tone="brand">
                        <Crown className="size-3" /> Admin
                      </Badge>
                    ) : (
                      <Badge>Member</Badge>
                    )}
                  </p>
                  <p className="truncate text-xs text-ink-muted">
                    {m.email && <>{m.email} · </>}Joined <LocalTime iso={m.joinedAt} />
                  </p>
                  <MoneyRow money={money?.[m.userId]} currency={currency} />
                </div>
                {isAdmin && !m.isYou && (
                  <div className="relative">
                    <button
                      type="button"
                      onClick={() => setOpenMenu(openMenu === m.id ? null : m.id)}
                      className="flex size-9 items-center justify-center rounded-xl text-ink-muted hover:bg-canvas hover:text-ink"
                      aria-label={`Manage ${m.name}`}
                      aria-expanded={openMenu === m.id}
                    >
                      <MoreHorizontal className="size-5" />
                    </button>
                    {openMenu === m.id && (
                      <div className="absolute right-0 top-10 z-10 w-52 rounded-xl border border-line bg-surface p-1.5 shadow-lift">
                        <button
                          type="button"
                          disabled={lastAdmin}
                          onClick={() => run(m.id, () => setMemberRole(m.id, m.role === "admin" ? "member" : "admin"))}
                          className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm text-ink hover:bg-canvas disabled:opacity-40"
                        >
                          <Crown className="size-4 text-ink-muted" />
                          {m.role === "admin" ? "Make regular member" : "Make admin"}
                        </button>
                        <button
                          type="button"
                          disabled={lastAdmin}
                          onClick={() => {
                            if (confirm(`Mark ${m.name} as having left the trip? They'll lose access, and the time will be recorded.`))
                              run(m.id, () => markMemberLeft(m.id));
                            else setOpenMenu(null);
                          }}
                          className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm text-rose-700 hover:bg-rose-50 disabled:opacity-40"
                        >
                          <UserMinus className="size-4" /> Mark as left
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      </Card>

      {past.length > 0 && (
        <Card>
          <div className="border-b border-line px-5 py-4 sm:px-6">
            <h2 className="font-semibold text-ink">Former members</h2>
            <p className="text-sm text-ink-muted">Kept for the record, so past costs stay traceable.</p>
          </div>
          <ul className="divide-y divide-line">
            {past.map((m) => (
              <li key={m.id} className="flex items-start gap-3 px-5 py-4 sm:px-6">
                <MemberAvatar m={m} />
                <div className="min-w-0 flex-1">
                  <p className="font-semibold text-ink">
                    {m.name} {m.isYou && <span className="text-xs font-medium text-ink-muted">(you)</span>}
                  </p>
                  <p className="text-xs text-ink-muted">
                    Joined <LocalTime iso={m.joinedAt} /> · Left {m.leftAt && <LocalTime iso={m.leftAt} />}
                  </p>
                  <MoneyRow money={money?.[m.userId]} currency={currency} />
                </div>
                <Badge>
                  <LogOut className="size-3" /> Left
                </Badge>
              </li>
            ))}
          </ul>
        </Card>
      )}
    </div>
  );
}
