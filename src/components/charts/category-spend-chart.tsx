"use client";

import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import type { CurrencyCode } from "@/lib/types";
import { formatMoney } from "@/lib/format";
import { CATEGORY_LABELS, type ExpenseCategory } from "@/lib/expenses/engine";
import { formatMinor } from "@/lib/expenses/money";

interface Datum {
  category: string;
  /** Major units, for bar length only. */
  amount: number;
  amountMinor: number;
}

/** Single-series magnitude chart: one hue, sorted bars, hover tooltip. */
export function CategorySpendChart({ data: input, currency }: { data: { category: ExpenseCategory; amountMinor: number }[]; currency: CurrencyCode }) {
  const data: Datum[] = input.map((d) => ({ category: CATEGORY_LABELS[d.category], amountMinor: d.amountMinor, amount: d.amountMinor / 100 }));
  const totalMinor = data.reduce((s, d) => s + d.amountMinor, 0);
  return (
    <div className="h-64 w-full" role="img" aria-label={`Spending by category: ${data.map((d) => `${d.category} ${formatMinor(d.amountMinor, currency)}`).join(", ")}`}>
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} layout="vertical" margin={{ top: 4, right: 16, bottom: 4, left: 8 }} barCategoryGap={10}>
          <CartesianGrid horizontal={false} stroke="#ece8e0" />
          <XAxis
            type="number"
            tickFormatter={(v: number) => formatMoney(v, currency, { compact: true })}
            tick={{ fill: "#6b7280", fontSize: 12 }}
            axisLine={false}
            tickLine={false}
          />
          <YAxis
            type="category"
            dataKey="category"
            width={84}
            tick={{ fill: "#3c4759", fontSize: 13, fontWeight: 600 }}
            axisLine={false}
            tickLine={false}
          />
          <Tooltip
            cursor={{ fill: "rgb(15 27 45 / 0.04)" }}
            content={({ active, payload }) => {
              if (!active || !payload?.length) return null;
              const d = payload[0]!.payload as Datum;
              return (
                <div className="rounded-xl border border-line bg-surface px-3 py-2 text-sm shadow-lift">
                  <p className="font-semibold text-ink">{d.category}</p>
                  <p className="tabular-nums text-ink-soft">
                    {formatMinor(d.amountMinor, currency)} · {Math.round((d.amountMinor / totalMinor) * 100)}%
                  </p>
                </div>
              );
            }}
          />
          <Bar dataKey="amount" fill="#20978b" radius={[0, 4, 4, 0]} maxBarSize={22} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
