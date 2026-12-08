import type { Metadata } from "next";
import { Wallet } from "lucide-react";
import { demoTrip, DEMO_PATH } from "@/lib/demo-data";
import { totalSpend } from "@/lib/finance";
import { formatMinor } from "@/lib/expenses/money";
import { coverFor } from "@/lib/images";
import { DemoHeroBadge, DemoNotice, TripHero } from "@/components/trips/trip-header";
import { TripTabs } from "@/components/trips/trip-tabs";

export const metadata: Metadata = { title: { default: "Demo trip", template: "%s · Demo · ROAMERS" } };

export default function DemoLayout({ children }: { children: React.ReactNode }) {
  const trip = demoTrip;
  const cities = trip.stops.map((s) => s.city);
  const cover = coverFor({ destination: cities[cities.length - 1], name: trip.name, stops: cities, seed: "demo" });
  return (
    <>
      <DemoNotice />
      <TripHero
        name={trip.name}
        cities={cities}
        startDate={trip.startDate}
        endDate={trip.endDate}
        members={trip.members}
        cover={cover.src}
        coverLabel={cover.exact ? cover.label : null}
        badges={<DemoHeroBadge />}
        meta={
          <span className="inline-flex items-center gap-1.5">
            <Wallet className="size-4" />
            {formatMinor(totalSpend(trip.expenses), trip.currency)} spent
          </span>
        }
      />
      <div className="mt-6">
        <TripTabs basePath={DEMO_PATH} />
      </div>
      <div className="mt-6">{children}</div>
    </>
  );
}
