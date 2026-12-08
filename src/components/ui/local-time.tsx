"use client";

import { useIsClient } from "@/hooks/use-is-client";

const presets = {
  datetime: { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" },
  short: { weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" },
  date: { day: "numeric", month: "short", year: "numeric" },
} satisfies Record<string, Intl.DateTimeFormatOptions>;

/** Formats a timestamp in the viewer's own time zone (client-side only, to avoid server/client mismatches). */
export function LocalTime({ iso, format = "datetime" }: { iso: string; format?: keyof typeof presets }) {
  const isClient = useIsClient();
  return (
    <time dateTime={iso} title={iso}>
      {isClient ? new Date(iso).toLocaleString(undefined, presets[format]) : "…"}
    </time>
  );
}
