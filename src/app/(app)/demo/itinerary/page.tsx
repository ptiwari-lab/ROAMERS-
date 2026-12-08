import { BedDouble, Camera, Car, Sparkles, UtensilsCrossed } from "lucide-react";
import { demoTrip } from "@/lib/demo-data";
import { formatDate, parseISODate } from "@/lib/format";
import type { ItineraryItem } from "@/lib/types";
import { Card } from "@/components/ui/card";
import { DemoRoutePlanner } from "@/components/route/demo-route-planner";

export const metadata = { title: "Itinerary" };

const kindIcon = { travel: Car, stay: BedDouble, sight: Camera, food: UtensilsCrossed, activity: Sparkles };

export default function ItineraryPage() {
  const trip = demoTrip;
  const days = new Map<string, ItineraryItem[]>();
  for (const item of [...trip.itinerary].sort((a, b) => (a.date + (a.time ?? "")).localeCompare(b.date + (b.time ?? "")))) {
    days.set(item.date, [...(days.get(item.date) ?? []), item]);
  }
  const start = parseISODate(trip.startDate).getTime();

  return (
    <div className="space-y-10">
      <section>
        <h2 className="mb-4 text-lg font-bold tracking-tight text-ink">Route planner</h2>
        <DemoRoutePlanner initial={trip.route} startDate={trip.startDate} endDate={trip.endDate} />
      </section>

      <section>
        <h2 className="text-lg font-bold tracking-tight text-ink">Day-by-day plan</h2>
        <p className="mt-1 text-sm text-ink-muted">Sample activities for the original route.</p>
        <div className="mt-4 grid gap-5 lg:grid-cols-2">
          {[...days.entries()].map(([date, items]) => {
            const dayNum = Math.round((parseISODate(date).getTime() - start) / 86_400_000) + 1;
            return (
              <Card key={date} className="p-5 sm:p-6">
                <div className="flex items-baseline gap-3">
                  <span className="rounded-lg bg-ink px-2 py-0.5 text-xs font-bold text-white">Day {dayNum}</span>
                  <h3 className="font-semibold text-ink">{formatDate(date, { weekday: "long", day: "numeric", month: "long" })}</h3>
                </div>
                <ol className="mt-4">
                  {items.map((item, i) => {
                    const Icon = kindIcon[item.kind];
                    return (
                      <li key={item.id} className="relative flex gap-4 pb-5 last:pb-0">
                        {i < items.length - 1 && <span className="absolute bottom-0 left-[19px] top-10 w-px bg-line" aria-hidden />}
                        <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-brand-50 text-brand-700 ring-1 ring-inset ring-brand-100">
                          <Icon className="size-[18px]" />
                        </span>
                        <div className="pt-0.5">
                          <p className="text-sm font-semibold text-ink">
                            {item.time && <span className="mr-2 font-mono text-xs text-ink-muted">{item.time}</span>}
                            {item.title}
                          </p>
                          <p className="text-sm text-ink-muted">
                            {item.location}
                            {item.note && <> · {item.note}</>}
                          </p>
                        </div>
                      </li>
                    );
                  })}
                </ol>
              </Card>
            );
          })}
        </div>
      </section>
    </div>
  );
}
