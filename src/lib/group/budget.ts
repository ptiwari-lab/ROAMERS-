/**
 * Trip budget summary. Pure and deterministic: computed from persisted expenses only.
 * Integer minor units throughout.
 *
 * - actualPaid:   every PAID expense.
 * - committed:    confirmed but not-yet-paid expenses that came from a compulsory/optional
 *                 request (people agreed to them). Never overlaps actualPaid.
 * - planned:      ordinary planned expenses — shown separately, NOT counted against the budget.
 * - Open/declined/pending proposals aren't expenses at all, so they can't be counted.
 */
export interface BudgetExpense {
  amount: number;
  status: "planned" | "paid";
  kind?: "standard" | "compulsory" | "optional";
}

export interface BudgetSummary {
  total: number;
  actualPaid: number;
  committed: number;
  used: number;
  remaining: number;
  planned: number;
  /** Whole percent of the budget used (paid + committed), floored; may exceed 100. */
  percentUsed: number;
  /** Highest alert threshold reached: 0, 75, 90 or 100. */
  alertLevel: 0 | 75 | 90 | 100;
}

export function budgetSummary(total: number, expenses: BudgetExpense[]): BudgetSummary {
  if (!Number.isSafeInteger(total) || total <= 0) throw new Error("Budget must be a positive whole number of minor units");
  let actualPaid = 0, committed = 0, planned = 0;
  for (const e of expenses) {
    if (!Number.isSafeInteger(e.amount) || e.amount <= 0) throw new Error("Invalid expense amount");
    if (e.status === "paid") actualPaid += e.amount;
    else if (e.kind === "compulsory" || e.kind === "optional") committed += e.amount;
    else planned += e.amount;
  }
  const used = actualPaid + committed;
  const percentUsed = Math.floor((used * 100) / total);
  const alertLevel = used >= total ? 100 : used * 100 >= total * 90 ? 90 : used * 100 >= total * 75 ? 75 : 0;
  return { total, actualPaid, committed, used, remaining: total - used, planned, percentUsed, alertLevel };
}

/** Would adding `amount` to what's already used go over the budget? */
export function exceedsBudget(summary: BudgetSummary, amount: number) {
  return summary.used + amount > summary.total;
}
