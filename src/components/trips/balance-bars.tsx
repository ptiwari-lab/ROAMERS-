import type { CurrencyCode, MemberBalance } from "@/lib/types";
import { formatMinor } from "@/lib/expenses/money";
import { Avatar } from "@/components/ui/avatar";

/** Diverging bars around zero: teal = is owed, amber = owes. Text labels carry the meaning too. */
export function BalanceBars({ balances, currency }: { balances: MemberBalance[]; currency: CurrencyCode }) {
  const max = Math.max(1, ...balances.map((b) => Math.abs(b.netMinor)));
  return (
    <ul className="space-y-4">
      {balances.map((b) => {
        const owed = b.netMinor >= 0;
        const settled = b.netMinor === 0;
        return (
          <li key={b.member.id} className="grid grid-cols-[auto_1fr] items-center gap-x-3 gap-y-1.5 sm:grid-cols-[auto_7rem_1fr_9rem]">
            <Avatar member={b.member} />
            <span className="font-semibold text-ink">{b.member.name}</span>
            <div className="relative col-span-2 h-3 rounded-full bg-canvas sm:col-span-1">
              <div className="absolute left-1/2 top-[-4px] h-5 w-px bg-line-strong" />
              {!settled && (
                <div
                  className={`absolute top-0 h-3 ${owed ? "left-1/2 rounded-r bg-brand-500" : "right-1/2 rounded-l bg-amber-400"}`}
                  style={{ width: `${(Math.abs(b.netMinor) / max) * 50}%` }}
                />
              )}
            </div>
            <span className="col-span-2 text-sm sm:col-span-1 sm:text-right">
              <span className={`font-bold tabular-nums ${settled ? "text-ink-muted" : owed ? "text-brand-700" : "text-amber-700"}`}>
                {settled ? "Settled" : `${owed ? "+" : "−"}${formatMinor(Math.abs(b.netMinor), currency)}`}
              </span>
              {!settled && <span className="ml-1.5 text-ink-muted">{owed ? "gets back" : "owes"}</span>}
            </span>
          </li>
        );
      })}
    </ul>
  );
}
