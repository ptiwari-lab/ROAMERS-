"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Suspense } from "react";
import { BarChart3, CalendarRange, HandCoins, LayoutGrid, Receipt, Scale, Settings, Users } from "lucide-react";
import { cn } from "@/lib/format";

const baseTabs = [
  { label: "Overview", segment: "", icon: LayoutGrid },
  { label: "Itinerary", segment: "itinerary", icon: CalendarRange },
  { label: "Expenses", segment: "expenses", icon: Receipt },
  { label: "Balances", segment: "balances", icon: Scale },
  { label: "Settlement", segment: "settlement", icon: HandCoins },
  { label: "Analytics", segment: "analytics", icon: BarChart3 },
  { label: "Members", segment: "members", icon: Users },
];

type TabsProps = { basePath: string; showSettings?: boolean };

export function TripTabs(props: TabsProps) {
  return (
    <Suspense fallback={<TabsList {...props} pathname={null} />}>
      <ActiveTabs {...props} />
    </Suspense>
  );
}

function ActiveTabs(props: TabsProps) {
  return <TabsList {...props} pathname={usePathname()} />;
}

function TabsList({ basePath, showSettings = false, pathname }: TabsProps & { pathname: string | null }) {
  const tabs = showSettings ? [...baseTabs, { label: "Settings", segment: "settings", icon: Settings }] : baseTabs;
  return (
    <nav className="-mx-4 overflow-x-auto px-4 py-1 sm:mx-0 sm:px-0 [scrollbar-width:none]" aria-label="Trip sections">
      <ul className="flex w-max min-w-full gap-1 rounded-2xl bg-surface p-1.5 shadow-card ring-1 ring-line">
        {tabs.map((t) => {
          const href = t.segment ? `${basePath}/${t.segment}` : basePath;
          const active = pathname === href;
          return (
            <li key={t.label}>
              <Link
                href={href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "flex items-center gap-1.5 rounded-xl px-3 py-2.5 text-sm font-semibold transition-colors",
                  active ? "bg-ocean-500 text-white shadow-sm" : "text-ink-muted hover:bg-canvas hover:text-ink",
                )}
              >
                <t.icon className="size-4" />
                {t.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
