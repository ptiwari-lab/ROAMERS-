import type { Metadata } from "next";
import { Suspense } from "react";
import { requireUser } from "@/lib/auth";
import { getPreferences } from "@/lib/data/group";
import { Card, CardHeader } from "@/components/ui/card";
import { PanelSkeleton } from "@/components/ui/panel-skeleton";
import { MigrationNotice } from "@/components/settlement/migration-notice";
import { InterestsForm } from "@/components/group/interests-form";

export const metadata: Metadata = { title: "Travel interests" };

export default function ProfilePage() {
  return (
    <div className="max-w-3xl space-y-6">
      <div>
        <h1 className="text-2xl font-extrabold tracking-tight text-ink sm:text-3xl">Your travel interests</h1>
        <p className="mt-1 text-ink-muted">Private preferences for future trip suggestions.</p>
      </div>
      <Suspense fallback={<PanelSkeleton rows={2} />}>
        <Prefs />
      </Suspense>
    </div>
  );
}

async function Prefs() {
  const user = await requireUser("/profile");
  const prefs = await getPreferences(user.id);
  if (!prefs.available) return <MigrationNotice file="20261208000007_group_travel.sql" />;
  return (
    <Card>
      <CardHeader title="Interests" description={`Signed in as ${user.fullName ?? user.email}`} />
      <div className="p-5 sm:p-6">
        <InterestsForm initial={prefs.interests} initialSacred={prefs.sacred} />
      </div>
    </Card>
  );
}
