import type { Metadata } from "next";
import { Suspense } from "react";
import { Bell, BellOff, Crown, Globe2, Megaphone, PiggyBank, Receipt, Route, UserPlus } from "lucide-react";
import type { NotificationKind } from "@/lib/supabase/database.types";
import { requireUser } from "@/lib/auth";
import { getNotifications } from "@/lib/data/group";
import { openNotification } from "@/lib/actions/group";
import { cn } from "@/lib/format";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { LocalTime } from "@/components/ui/local-time";
import { PanelSkeleton } from "@/components/ui/panel-skeleton";
import { MigrationNotice } from "@/components/settlement/migration-notice";
import { MarkAllRead } from "@/components/group/mark-all-read";

export const metadata: Metadata = { title: "Notifications" };

const ICONS: Record<NotificationKind, typeof Bell> = {
  expense_request: Receipt,
  expense_response: Receipt,
  expense_confirmed: Receipt,
  expense_cancelled: Receipt,
  join_request: UserPlus,
  join_decision: Globe2,
  member_joined: UserPlus,
  itinerary: Route,
  leadership: Crown,
  budget: PiggyBank,
  announcement: Megaphone,
};

export default function NotificationsPage() {
  return (
    <div className="max-w-3xl space-y-6">
      <Suspense fallback={<PanelSkeleton rows={3} />}>
        <List />
      </Suspense>
    </div>
  );
}

async function List() {
  await requireUser("/notifications");
  const { available, items } = await getNotifications();
  const unread = items.filter((n) => !n.read_at).length;
  return (
    <>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-extrabold tracking-tight text-ink sm:text-3xl">
            <Bell className="size-7 text-coral-500" /> Notifications
          </h1>
          <p className="mt-1 text-ink-muted">{unread ? `${unread} unread` : "You're all caught up."} New ones appear when you refresh.</p>
        </div>
        {unread > 0 && <MarkAllRead />}
      </div>
      {!available ? (
        <MigrationNotice file="20261208000007_group_travel.sql" />
      ) : items.length === 0 ? (
        <EmptyState icon={BellOff} title="No notifications yet" description="Expense requests, join requests, leadership changes, budget alerts and announcements will show up here." />
      ) : (
        <Card>
          <ul className="divide-y divide-line">
            {items.map((n) => {
              const Icon = ICONS[n.kind] ?? Bell;
              return (
                <li key={n.id}>
                  <form action={openNotification}>
                    <input type="hidden" name="id" value={n.id} />
                    <input type="hidden" name="link" value={n.link ?? "/notifications"} />
                    <button type="submit" className={cn("flex w-full gap-3 px-5 py-4 text-left transition-colors hover:bg-canvas", !n.read_at && "bg-ocean-50/60")}>
                      <span className={cn("flex size-9 shrink-0 items-center justify-center rounded-xl", n.read_at ? "bg-canvas text-ink-muted" : "bg-ocean-100 text-ocean-700")}>
                        <Icon className="size-4" />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className={cn("block break-words text-sm", n.read_at ? "text-ink-soft" : "font-semibold text-ink")}>{n.title}</span>
                        {n.body && <span className="mt-0.5 block break-words text-sm text-ink-muted">{n.body}</span>}
                        <span className="mt-1 block text-xs text-ink-muted">
                          <LocalTime iso={n.created_at} />
                          {!n.read_at && <span className="ml-2 font-semibold text-coral-700">● Unread</span>}
                        </span>
                      </span>
                    </button>
                  </form>
                </li>
              );
            })}
          </ul>
        </Card>
      )}
    </>
  );
}
