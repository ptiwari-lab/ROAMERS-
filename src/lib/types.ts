export type CurrencyCode = "INR" | "USD" | "EUR" | "GBP" | "AED" | "SGD" | "THB" | "JPY";

export type TripStatus = "upcoming" | "active" | "past";

import type { ExpenseRecord, MembershipPeriod } from "./expenses/engine";

export interface Member {
  id: string;
  name: string;
  /** Optional e-mail, used for invites once auth is connected. */
  email?: string;
  role: "admin" | "member";
  /** Tailwind classes for the avatar chip. */
  avatarClass: string;
}

export interface Stop {
  city: string;
  nights: number;
}

export interface ItineraryItem {
  id: string;
  /** ISO date, YYYY-MM-DD */
  date: string;
  time?: string;
  title: string;
  location: string;
  kind: "travel" | "stay" | "sight" | "food" | "activity";
  note?: string;
}


import type { Route } from "./route";

export interface Trip {
  id: string;
  name: string;
  origin: string;
  destination: string;
  stops: Stop[];
  /** Multi-stop route with travel modes (demo trips only; real trips load from Supabase). */
  route: Route;
  /** ISO date, YYYY-MM-DD */
  startDate: string;
  /** ISO date, YYYY-MM-DD */
  endDate: string;
  currency: CurrencyCode;
  coverGradient: string;
  members: Member[];
  itinerary: ItineraryItem[];
  /** Amounts in integer minor units (paise). */
  expenses: ExpenseRecord[];
  memberships: MembershipPeriod[];
  timeZone: string;
  /** True for bundled sample content that is never persisted. */
  isDemo: boolean;
}

export interface NewTripInput {
  name: string;
  origin: string;
  destination: string;
  startDate: string;
  endDate: string;
  currency: CurrencyCode;
}

export interface MemberBalance {
  member: Member;
  /** All money below is in integer minor units (paise). */
  paidMinor: number;
  shareMinor: number;
  /** Positive: is owed money. Negative: owes money. */
  netMinor: number;
}

export interface Transfer {
  from: Member;
  to: Member;
  amountMinor: number;
}
