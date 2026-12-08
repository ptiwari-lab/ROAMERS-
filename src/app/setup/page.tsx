import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Logo } from "@/components/layout/logo";
import { SetupRequired } from "@/components/setup-required";
import { isSupabaseConfigured } from "@/lib/supabase/config";

export const metadata: Metadata = { title: "Connect your database" };

export default function SetupPage() {
  // Once configured there's nothing to set up: go to the real dashboard.
  if (isSupabaseConfigured) redirect("/dashboard");
  return (
    <div className="min-h-dvh bg-canvas px-5 py-6 sm:px-10">
      <Logo />
      <div className="py-10">
        <SetupRequired />
      </div>
    </div>
  );
}
