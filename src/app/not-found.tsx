import Link from "next/link";
import { Compass } from "lucide-react";
import { Logo } from "@/components/layout/logo";

export default function NotFound() {
  return (
    <div className="flex min-h-dvh flex-col bg-canvas px-5 py-6 sm:px-10">
      <Logo />
      <div className="mx-auto my-auto max-w-md py-16 text-center">
        <span className="mx-auto flex size-12 items-center justify-center rounded-2xl bg-ocean-50 text-ocean-600">
          <Compass className="size-6" />
        </span>
        <h1 className="mt-4 text-3xl font-extrabold tracking-tight text-ink">Page not found</h1>
        <p className="mt-2 text-ink-soft">
          This page could not be found. If it&apos;s a trip, it may not exist or you may not be a member of it.
        </p>
        <div className="mt-6 flex justify-center gap-2">
          <Link href="/dashboard" className="inline-flex h-10 items-center rounded-xl bg-coral-600 px-4 text-sm font-semibold text-white hover:bg-coral-700">
            Go to dashboard
          </Link>
          <Link href="/" className="inline-flex h-10 items-center rounded-xl px-4 text-sm font-semibold text-ink-soft ring-1 ring-line hover:bg-surface">
            Home
          </Link>
        </div>
      </div>
    </div>
  );
}
