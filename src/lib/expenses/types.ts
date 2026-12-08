import type { ExpenseCategory, ExpenseRecord, ExpenseStatus, MembershipPeriod, SplitType } from "./engine";

/** What the Add/Edit Expense form submits. Money is in minor units (paise). */
export interface ExpenseInput {
  id: string | null;
  title: string;
  amountMinor: number;
  category: ExpenseCategory;
  expenseDate: string;
  expenseTime: string | null;
  paidBy: string;
  splitType: SplitType;
  status: ExpenseStatus;
  notes: string;
  participants: { userId: string; shareMinor?: number }[];
}

export type ApiResult = { ok: true } | { ok: false; error: string };

/** Implemented by the live (Supabase) and demo (in-memory) bindings. */
export interface ExpenseApi {
  save(input: ExpenseInput): Promise<ApiResult>;
  setStatus(expenseId: string, status: ExpenseStatus): Promise<ApiResult>;
  remove(expenseId: string): Promise<ApiResult>;
}

/** A person shown in the expense UI (one entry per user, however many membership periods). */
export interface ExpensePerson {
  userId: string;
  name: string;
  avatarClass: string;
  isAdmin: boolean;
  /** Still an active member. */
  active: boolean;
  isYou: boolean;
}

export interface ExpenseBoardData {
  tripId: string;
  currency: string;
  timeZone: string;
  startDate: string;
  endDate: string;
  people: ExpensePerson[];
  memberships: MembershipPeriod[];
  expenses: ExpenseRecord[];
  /** Signed-in user (or the person the demo is "acting as"). */
  me: string;
  isAdmin: boolean;
  /** False when the trip is closed. */
  canEdit: boolean;
}
