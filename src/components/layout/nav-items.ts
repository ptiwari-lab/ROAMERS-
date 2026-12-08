import { Bell, Compass, LayoutDashboard, Map, PlusCircle, Ticket } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { DEMO_PATH } from "@/lib/demo-data";

export interface NavItem {
  label: string;
  short?: string;
  href: string;
  icon: LucideIcon;
  /** Match nested routes too. */
  matchPrefix?: string;
  badge?: string;
  /** Shown in the phone tab bar (max 4). */
  tab?: boolean;
  /** Hidden from sidebar/drawer (e.g. shown in the account area there instead). */
  tabOnly?: boolean;
}

export const primaryNav: NavItem[] = [
  { label: "Dashboard", short: "Trips", href: "/dashboard", icon: LayoutDashboard, matchPrefix: "/trips/", tab: true },
  { label: "Explore public trips", short: "Explore", href: "/explore", icon: Compass, matchPrefix: "/explore", tab: true },
  { label: "New trip", short: "New", href: "/trips/new", icon: PlusCircle, tab: true },
  { label: "Join a trip", short: "Join", href: "/join", icon: Ticket, matchPrefix: "/join" },
  { label: "Notifications", short: "Alerts", href: "/notifications", icon: Bell, tab: true, tabOnly: true },
  { label: "Demo trip", short: "Demo", href: DEMO_PATH, icon: Map, matchPrefix: DEMO_PATH, badge: "Demo" },
];

export function isActive(pathname: string, item: NavItem) {
  if (pathname === item.href) return true;
  if (item.href === "/dashboard") return pathname.startsWith("/trips/") && pathname !== "/trips/new";
  return !!item.matchPrefix && pathname.startsWith(item.matchPrefix);
}
