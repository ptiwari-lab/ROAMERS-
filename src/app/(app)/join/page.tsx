import type { Metadata } from "next";
import { Ticket } from "lucide-react";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { Card } from "@/components/ui/card";
import { JoinForm } from "@/components/trips/join-form";
import { SetupRequired } from "@/components/setup-required";

export const metadata: Metadata = { title: "Join a trip" };

export default function JoinPage() {
  if (!isSupabaseConfigured) return <SetupRequired />;
  return (
    <div className="mx-auto max-w-md pt-4">
      <Card className="p-6 sm:p-8">
        <span className="flex size-12 items-center justify-center rounded-2xl bg-brand-50 text-brand-600">
          <Ticket className="size-6" />
        </span>
        <h1 className="mt-5 text-2xl font-extrabold tracking-tight text-ink">Join a trip</h1>
        <p className="mt-2 text-ink-soft">Enter the invite code a trip admin shared with you, or just open their invite link.</p>
        <div className="mt-6">
          <JoinForm />
        </div>
      </Card>
    </div>
  );
}
