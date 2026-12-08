import type { ExpenseRecord, MembershipPeriod } from "./engine";
import type { ExpenseBoardData, ExpensePerson } from "./types";

interface MemberLike {
  userId: string;
  name: string;
  avatarClass: string;
  role: "admin" | "member";
  status: "active" | "left";
  joinedAt: string;
  leftAt: string | null;
}

/** Builds the expense screen's data from a roster with one row per membership period. */
export function buildBoardData(args: {
  tripId: string;
  currency: string;
  timeZone: string;
  startDate: string;
  endDate: string;
  members: MemberLike[];
  expenses: ExpenseRecord[];
  me: string;
  isAdmin: boolean;
  canEdit: boolean;
}): ExpenseBoardData {
  const memberships: MembershipPeriod[] = args.members.map((m) => ({ userId: m.userId, joinedAt: m.joinedAt, leftAt: m.leftAt }));
  const people = new Map<string, ExpensePerson>();
  for (const m of args.members) {
    const prev = people.get(m.userId);
    const active = m.status === "active";
    people.set(m.userId, {
      userId: m.userId,
      name: m.name,
      avatarClass: m.avatarClass,
      isAdmin: (prev?.isAdmin ?? false) || (active && m.role === "admin"),
      active: (prev?.active ?? false) || active,
      isYou: m.userId === args.me,
    });
  }
  const ordered = [...people.values()].sort((a, b) => Number(b.active) - Number(a.active) || a.name.localeCompare(b.name));
  return {
    tripId: args.tripId,
    currency: args.currency,
    timeZone: args.timeZone,
    startDate: args.startDate,
    endDate: args.endDate,
    people: ordered,
    memberships,
    expenses: args.expenses,
    me: args.me,
    isAdmin: args.isAdmin,
    canEdit: args.canEdit,
  };
}
