/**
 * DEMO CONTENT — bundled sample data shipped with the app.
 * It is never written to or read from Supabase. Every surface that renders
 * it shows a "Demo" label so it can't be mistaken for persisted user data.
 */
import type { Trip } from "./types";
import type { Route } from "./route";
import { splitEqual, type ExpenseCategory, type ExpenseRecord, type ExpenseShare, type MembershipPeriod } from "./expenses/engine";

export const DEMO_TRIP_ID = "demo-rajasthan";
export const DEMO_PATH = "/demo";

const aman = { id: "m-aman", name: "Aman", role: "admin" as const, avatarClass: "bg-brand-100 text-brand-800" };
const riya = { id: "m-riya", name: "Riya", role: "member" as const, avatarClass: "bg-amber-100 text-amber-800" };
const karan = { id: "m-karan", name: "Karan", role: "member" as const, avatarClass: "bg-indigo-100 text-indigo-800" };
const neha = { id: "m-neha", name: "Neha", role: "member" as const, avatarClass: "bg-rose-100 text-rose-800" };
const all = [aman.id, riya.id, karan.id];
const four = [aman.id, riya.id, karan.id, neha.id];
const afterKaran = [aman.id, riya.id, neha.id];

/**
 * Who was on the trip when (IST). Neha joins on Day 4; Karan flies home
 * early on the morning of Day 7.
 */
export const demoMemberships: MembershipPeriod[] = [
  { userId: aman.id, joinedAt: "2026-11-20T10:00:00+05:30", leftAt: null },
  { userId: riya.id, joinedAt: "2026-11-20T10:05:00+05:30", leftAt: null },
  { userId: karan.id, joinedAt: "2026-11-20T11:30:00+05:30", leftAt: "2026-12-10T08:00:00+05:30" },
  { userId: neha.id, joinedAt: "2026-12-07T10:00:00+05:30", leftAt: null },
];

/** Whole rupees → paise (demo amounts are whole rupees, so this is exact). */
const rs = (rupees: number) => Math.round(rupees * 100);
const equal = (total: number, ids: string[], payer: string): ExpenseShare[] => {
  const r = splitEqual(total, ids, payer);
  if (!r.ok) throw new Error(r.error);
  return r.value;
};
function exp(
  id: string,
  title: string,
  rupees: number,
  category: ExpenseCategory,
  date: string,
  time: string | null,
  paidBy: string,
  splitWith: string[] | Record<string, number>,
  status: "paid" | "planned" = "paid",
  notes: string | null = null,
): ExpenseRecord {
  const amountMinor = rs(rupees);
  const shares = Array.isArray(splitWith)
    ? equal(amountMinor, splitWith, paidBy)
    : Object.entries(splitWith).map(([userId, r]) => ({ userId, shareMinor: rs(r), explicitlyIncluded: false }));
  return {
    id, title, amountMinor, currency: "INR", category, expenseDate: date, expenseTime: time, paidBy,
    splitType: Array.isArray(splitWith) ? "equal" : "exact", status, createdBy: paidBy, notes,
    shares: shares.sort((a, b) => b.shareMinor - a.shareMinor || (a.userId < b.userId ? -1 : 1)),
  };
}


/** Delhi → Jaipur (train) → Pushkar (cab) → Udaipur (bus). Times in IST. */
const demoRoute: Route = {
  stops: [
    { id: "d-delhi", name: "Delhi", location: "New Delhi Railway Station", kind: "origin", position: 0, arrivalAt: null, departureAt: "2026-12-04T06:00:00+05:30", notes: "Shatabdi Express, coach C3. Meet at platform 1 by 5:30." },
    { id: "d-jaipur", name: "Jaipur", location: "Jaipur Old City, Rajasthan", kind: "stop", position: 1, arrivalAt: "2026-12-04T10:30:00+05:30", departureAt: "2026-12-06T09:00:00+05:30", notes: "Haveli stay near Hawa Mahal. Amber Fort on day 2." },
    { id: "d-pushkar", name: "Pushkar", location: "Pushkar Lake, Ajmer district", kind: "stop", position: 2, arrivalAt: "2026-12-06T12:00:00+05:30", departureAt: "2026-12-08T08:00:00+05:30", notes: "Lakeside guesthouse. Camel safari on the 7th." },
    { id: "d-udaipur", name: "Udaipur", location: "Lake Pichola, Rajasthan", kind: "destination", position: 3, arrivalAt: "2026-12-08T14:30:00+05:30", departureAt: null, notes: "Lake-view hotel for 3 nights, then fly home on the 11th." },
  ],
  legs: [
    { id: "d-leg-1", fromStopId: "d-delhi", toStopId: "d-jaipur", travelMode: "train" },
    { id: "d-leg-2", fromStopId: "d-jaipur", toStopId: "d-pushkar", travelMode: "car" },
    { id: "d-leg-3", fromStopId: "d-pushkar", toStopId: "d-udaipur", travelMode: "bus" },
  ],
};

export const demoTrip: Trip = {
  id: DEMO_TRIP_ID,
  name: "Royal Rajasthan Road Trip",
  origin: "Delhi",
  destination: "Udaipur",
  stops: [
    { city: "Delhi", nights: 0 },
    { city: "Jaipur", nights: 2 },
    { city: "Pushkar", nights: 2 },
    { city: "Udaipur", nights: 3 },
  ],
  route: demoRoute,
  startDate: "2026-12-04",
  endDate: "2026-12-11",
  currency: "INR",
  coverGradient: "from-amber-200 via-orange-200 to-rose-200",
  members: [aman, riya, karan, neha],
  itinerary: [
    { id: "i1", date: "2026-12-04", time: "06:00", title: "Train Delhi → Jaipur", location: "Shatabdi Express", kind: "travel", note: "Breakfast served on board" },
    { id: "i2", date: "2026-12-04", time: "14:00", title: "Check in · Haveli stay", location: "Jaipur Old City", kind: "stay" },
    { id: "i3", date: "2026-12-04", time: "19:30", title: "Dinner at Chokhi Dhani", location: "Jaipur", kind: "food" },
    { id: "i4", date: "2026-12-05", time: "08:00", title: "Amber Fort & Panna Meena ka Kund", location: "Amer", kind: "sight" },
    { id: "i5", date: "2026-12-05", time: "15:00", title: "Hawa Mahal & City Palace", location: "Jaipur", kind: "sight" },
    { id: "i6", date: "2026-12-05", time: "18:00", title: "Bazaar walk · Johari & Bapu", location: "Jaipur", kind: "activity" },
    { id: "i7", date: "2026-12-06", time: "09:00", title: "Cab Jaipur → Pushkar", location: "via Ajmer", kind: "travel" },
    { id: "i8", date: "2026-12-06", time: "17:30", title: "Sunset at Savitri Mata Temple", location: "Pushkar", kind: "sight" },
    { id: "i9", date: "2026-12-07", time: "07:00", title: "Pushkar Lake ghats", location: "Pushkar", kind: "sight" },
    { id: "i10", date: "2026-12-07", time: "16:00", title: "Desert camel safari", location: "Pushkar dunes", kind: "activity" },
    { id: "i11", date: "2026-12-08", time: "08:00", title: "Bus Pushkar → Udaipur", location: "Volvo sleeper coach", kind: "travel", note: "~6h 30m" },
    { id: "i12", date: "2026-12-08", time: "18:00", title: "Lake Pichola boat ride", location: "Udaipur", kind: "activity" },
    { id: "i13", date: "2026-12-09", time: "10:00", title: "City Palace & Jagdish Temple", location: "Udaipur", kind: "sight" },
    { id: "i14", date: "2026-12-10", time: "09:00", title: "Day trip to Kumbhalgarh", location: "Kumbhalgarh", kind: "sight" },
    { id: "i15", date: "2026-12-11", time: "11:00", title: "Flight Udaipur → Delhi", location: "UDR → DEL", kind: "travel" },
  ],
  expenses: [
    exp("e1", "Shatabdi tickets Delhi → Jaipur", 3870, "transport", "2026-12-04", "06:00", aman.id, all),
    exp("e2", "Station cabs in Jaipur", 1150, "transport", "2026-12-04", "11:30", karan.id, all),
    exp("e3", "Haveli stay, Jaipur (2 nights)", 14400, "stay", "2026-12-04", null, riya.id, all, "paid", "Booked in November, paid at check-in."),
    exp("e4", "Chokhi Dhani dinner", 3600, "food", "2026-12-04", "20:00", aman.id, all),
    exp("e5", "Amber Fort tickets & guide", 2100, "activities", "2026-12-05", "09:00", karan.id, all),
    exp("e6", "Lunch at LMB", 1860, "food", "2026-12-05", "13:30", riya.id, all),
    exp("e7", "Block-print quilts", 4200, "shopping", "2026-12-05", "18:30", riya.id, [riya.id, karan.id]),
    exp("e8", "Dinner at Peacock Rooftop", 2400, "food", "2026-12-05", "21:00", riya.id, all),
    exp("e9", "Cab Jaipur → Pushkar", 3400, "transport", "2026-12-06", "09:00", aman.id, all),
    exp("e10", "Lakeside guesthouse, Pushkar (2 nights)", 9000, "stay", "2026-12-06", null, karan.id, all),
    exp("e11", "Rooftop café dinner", 1950, "food", "2026-12-06", "20:00", karan.id, all),
    exp("e12", "Scooter rental (all four)", 1600, "transport", "2026-12-07", "11:00", karan.id, four),
    exp("e13", "Camel safari", 4500, "activities", "2026-12-07", "16:00", riya.id, four),
    exp("e14", "Bus tickets Pushkar → Udaipur", 2850, "transport", "2026-12-08", "08:00", karan.id, four),
    exp("e15", "Lake-view hotel, Udaipur (3 nights)", 22500, "stay", "2026-12-08", null, aman.id,
      { [aman.id]: 6750, [riya.id]: 6750, [neha.id]: 6750, [karan.id]: 2250 }, "planned",
      "Pre-booked. Karan pays for 1 night only because he leaves early."),
    exp("e16", "Kumbhalgarh day-trip cab", 3000, "transport", "2026-12-10", "09:00", neha.id, afterKaran, "planned"),
    exp("e17", "Flights Udaipur → Delhi", 16500, "transport", "2026-12-11", "11:00", aman.id, afterKaran, "planned", "IndiGo, booked with the hotel."),
  ],
  memberships: demoMemberships,
  timeZone: "Asia/Kolkata",
  isDemo: true,
};

/** All bundled demo trips. */
export const demoTrips: Trip[] = [demoTrip];

export function getDemoTrip(id: string): Trip | undefined {
  return demoTrips.find((t) => t.id === id);
}
