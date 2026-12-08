import type { Metadata } from "next";
import { Link2 } from "lucide-react";
import { demoTrip } from "@/lib/demo-data";
import type { TripMemberView } from "@/lib/data/queries";
import { memberMoney } from "@/lib/members/money";
import { Card, CardHeader } from "@/components/ui/card";
import { MembersManager } from "@/components/trips/members-manager";

export const metadata: Metadata = { title: "Members" };

export default function DemoMembersPage() {
  const trip = demoTrip;
  const byId = new Map(trip.members.map((m) => [m.id, m]));
  const members: TripMemberView[] = trip.memberships.map((p) => {
    const m = byId.get(p.userId)!;
    return {
      id: p.userId,
      userId: p.userId,
      role: m.role,
      status: p.leftAt ? "left" : "active",
      joinedAt: p.joinedAt,
      leftAt: p.leftAt,
      name: m.name,
      email: null,
      avatarClass: m.avatarClass,
      isYou: p.userId === trip.members[0]!.id,
    };
  });
  const money = memberMoney(members.map((m) => m.userId), trip.expenses);
  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_360px] [&>*]:min-w-0">
      <MembersManager members={members} isAdmin={false} money={money} currency={trip.currency} />
      <div>
        <Card>
          <CardHeader title="Invite friends" description="On your own trips, share a link or a 10-character code." />
          <div className="space-y-3 p-5 text-sm text-ink-soft sm:p-6">
            <p className="flex gap-2">
              <Link2 className="mt-0.5 size-4 shrink-0 text-ink-muted" />
              Each real trip has its own invite link and code with copy buttons here. Admins can also generate a new code, which stops the old one
              from working.
            </p>
            <p className="text-ink-muted">
              The sample trip can&apos;t be joined. Neha shows how a late joiner works: she joined on Day 4, so she only shares expenses from then on.
              Karan left on Day 7 and keeps his history.
            </p>
          </div>
        </Card>
      </div>
    </div>
  );
}
