"use client";

import { useState } from "react";
import { FlaskConical, RotateCcw } from "lucide-react";
import { buildExpenseShares, type ExpenseRecord } from "@/lib/expenses/engine";
import type { ApiResult, ExpenseApi, ExpenseBoardData } from "@/lib/expenses/types";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/field";
import { ExpenseBoard } from "./expense-board";

const wait = () => new Promise((r) => setTimeout(r, 120));

/**
 * The demo trip's expenses, editable in memory only. Uses the same engine
 * and permission rules as the database; nothing is sent to Supabase and a
 * refresh restores the original data.
 */
export function DemoExpenseBoard({ initial }: { initial: ExpenseBoardData }) {
  const [expenses, setExpenses] = useState<ExpenseRecord[]>(initial.expenses);
  const [actingAs, setActingAs] = useState(initial.me);
  const [seq, setSeq] = useState(1);

  const actor = initial.people.find((p) => p.userId === actingAs)!;
  const data: ExpenseBoardData = {
    ...initial,
    expenses,
    me: actingAs,
    isAdmin: actor.isAdmin,
    people: initial.people.map((p) => ({ ...p, isYou: p.userId === actingAs })),
  };
  const nameOf = (id: string) => initial.people.find((p) => p.userId === id)?.name ?? id;
  const mayChange = (e: ExpenseRecord) => actor.isAdmin || e.createdBy === actingAs || e.paidBy === actingAs;
  const denied: ApiResult = { ok: false, error: "Only the person who added this expense, the payer or a trip admin can change it." };

  const api: ExpenseApi = {
    async save(input) {
      await wait();
      const old = input.id ? expenses.find((e) => e.id === input.id) : undefined;
      if (input.id && !old) return { ok: false, error: "That expense no longer exists." };
      if (old && !mayChange(old)) return denied;
      if (!input.title.trim()) return { ok: false, error: "Give the expense a title." };
      const shares = buildExpenseShares(input, {
        memberships: initial.memberships,
        timeZone: initial.timeZone,
        callerIsAdmin: actor.isAdmin,
        previous: old ? { expenseDate: old.expenseDate, expenseTime: old.expenseTime, shares: old.shares } : undefined,
        nameOf,
      });
      if (!shares.ok) return shares;
      const record: ExpenseRecord = {
        id: old?.id ?? `demo-new-${seq}`,
        title: input.title.trim(),
        amountMinor: input.amountMinor,
        currency: initial.currency,
        category: input.category,
        expenseDate: input.expenseDate,
        expenseTime: input.expenseTime,
        paidBy: input.paidBy,
        splitType: input.splitType,
        status: input.status,
        createdBy: old?.createdBy ?? actingAs,
        notes: input.notes.trim() || null,
        shares: [...shares.value].sort((a, b) => b.shareMinor - a.shareMinor || (a.userId < b.userId ? -1 : 1)),
      };
      setExpenses((cur) => (old ? cur.map((e) => (e.id === old.id ? record : e)) : [...cur, record]));
      if (!old) setSeq((n) => n + 1);
      return { ok: true };
    },
    async setStatus(id, status) {
      await wait();
      const e = expenses.find((x) => x.id === id);
      if (!e) return { ok: false, error: "That expense no longer exists." };
      if (!mayChange(e)) return denied;
      setExpenses((cur) => cur.map((x) => (x.id === id ? { ...x, status } : x)));
      return { ok: true };
    },
    async remove(id) {
      await wait();
      const e = expenses.find((x) => x.id === id);
      if (!e) return { ok: false, error: "That expense no longer exists." };
      if (!mayChange(e)) return denied;
      setExpenses((cur) => cur.filter((x) => x.id !== id));
      return { ok: true };
    },
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 rounded-2xl border border-violet-200 bg-violet-50/70 p-4 text-sm text-violet-950 sm:flex-row sm:items-center">
        <FlaskConical className="hidden size-5 shrink-0 text-violet-600 sm:block" />
        <p className="flex-1">
          <span className="font-semibold">Try it. Changes here are not saved.</span> This demo runs the same splitting rules as real trips. Neha joined on
          Day 4 and Karan left on Day 7, so they&apos;re left out of expenses outside their time on the trip. Act as Riya to see the member rules,
          or as Aman (admin) to override them.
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
          <Button variant="secondary" size="sm" onClick={() => setExpenses(initial.expenses)}>
            <RotateCcw className="size-3.5" /> Reset
          </Button>
        </div>
      </div>
      <ExpenseBoard data={data} api={api} />
    </div>
  );
}
