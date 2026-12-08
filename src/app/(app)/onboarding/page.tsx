import type { Metadata } from "next";
import { Suspense } from "react";
import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { getPreferences } from "@/lib/data/group";
import { Card } from "@/components/ui/card";
import { PanelSkeleton } from "@/components/ui/panel-skeleton";
import { InterestsForm } from "@/components/group/interests-form";

export const metadata: Metadata = { title: "Welcome" };

export default function OnboardingPage() {
  return (
    <div className="mx-auto max-w-3xl">
      <Suspense fallback={<PanelSkeleton rows={2} />}>
        <Onboarding />
      </Suspense>
    </div>
  );
}

async function Onboarding() {
  const user = await requireUser("/onboarding");
  const prefs = await getPreferences(user.id);
  if (!prefs.available) redirect("/dashboard");
  return (
    <Card className="p-6 sm:p-8">
      <p className="text-sm font-bold text-coral-600">Welcome to ROAMERS{user.fullName ? `, ${user.fullName.split(" ")[0]}` : ""}!</p>
      <h1 className="mt-1 text-3xl font-extrabold tracking-tight text-ink">What kind of traveller are you?</h1>
      <p className="mt-1 text-ink-muted">Pick any that apply and we&apos;ll suggest destinations on your dashboard. Or skip. You can change this later from your account menu.</p>
      <div className="mt-6">
        <InterestsForm initial={prefs.interests} initialSacred={prefs.sacred} onboarding />
      </div>
    </Card>
  );
}
