import type { Metadata } from "next";
import Link from "next/link";
import { ChevronLeft } from "lucide-react";
import { CreateTripForm } from "@/components/trips/create-trip-form";
import { isSupabaseConfigured } from "@/lib/supabase/config";

export const metadata: Metadata = { title: "Create a trip" };

export default function NewTripPage() {
  return (
    <>
      <Link href="/dashboard" className="inline-flex items-center gap-1 text-sm font-medium text-ink-muted hover:text-ink">
        <ChevronLeft className="size-4" /> Dashboard
      </Link>
      <h1 className="mt-3 text-3xl font-extrabold tracking-tight text-ink">Create a new trip</h1>
      <p className="mt-2 max-w-xl text-ink-soft">Start with the basics — you can add members, stops and expenses once it&apos;s set up.</p>
      <div className="mt-8">
        <CreateTripForm supabaseConnected={isSupabaseConfigured} />
      </div>
    </>
  );
}
