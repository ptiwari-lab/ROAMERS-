// Display helpers for trip-local dates. Expense dates are plain calendar
// dates (YYYY-MM-DD) in the trip's time zone, so they're formatted in UTC
// to avoid shifting by the viewer's own zone.

export function formatDay(date: string, opts: Intl.DateTimeFormatOptions = { weekday: "short", day: "numeric", month: "short" }) {
  return new Intl.DateTimeFormat("en-IN", { ...opts, timeZone: "UTC" }).format(new Date(`${date}T00:00:00Z`));
}

export function formatClock(time: string) {
  return new Intl.DateTimeFormat("en-IN", { hour: "numeric", minute: "2-digit", hour12: true, timeZone: "UTC" }).format(
    new Date(`1970-01-01T${time}:00Z`),
  );
}

/** An instant (joined_at / left_at) shown in the trip's zone. */
export function formatInstant(iso: string, timeZone: string) {
  return new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit", hour12: true, timeZone }).format(
    new Date(iso),
  );
}

/** Day number within the trip (1-based), or null outside it. */
export function tripDayNumber(date: string, startDate: string, endDate: string) {
  if (date < startDate || date > endDate) return null;
  return Math.round((Date.parse(`${date}T00:00:00Z`) - Date.parse(`${startDate}T00:00:00Z`)) / 86_400_000) + 1;
}

/** Today's calendar date in a time zone. */
export function todayIn(timeZone: string) {
  return new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
}
