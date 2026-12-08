"use client"; // Error boundaries must be Client Components

import Link from "next/link";
import { AlertTriangle, RotateCcw } from "lucide-react";

/** Shown instead of a blank/raw error page when a page in the app fails to load. */
export default function AppError({ error, retry }: { error: unknown; retry: () => void }) {
  const digest = typeof error === "object" && error && "digest" in error ? String((error as { digest?: unknown }).digest ?? "") : "";
  return (
    <div className="mx-auto max-w-lg rounded-[var(--radius-card)] bg-surface p-8 text-center shadow-card ring-1 ring-line">
      <span className="mx-auto flex size-12 items-center justify-center rounded-2xl bg-coral-50 text-coral-600">
        <AlertTriangle className="size-6" />
      </span>
      <h1 className="mt-4 text-2xl font-extrabold tracking-tight text-ink">This page couldn&apos;t load</h1>
      <p className="mt-2 text-sm text-ink-soft">
        Something went wrong while loading your data. Nothing was changed. Try again in a moment. If it keeps happening, check that every database
        migration has been run (see PROJECT_STATUS.md).
      </p>
      {digest && <p className="mt-2 font-mono text-xs text-ink-muted">Reference: {digest}</p>}
      <div className="mt-6 flex justify-center gap-2">
        <button
          type="button"
          onClick={() => retry()}
          className="inline-flex h-10 items-center gap-2 rounded-xl bg-coral-600 px-4 text-sm font-semibold text-white hover:bg-coral-700"
        >
          <RotateCcw className="size-4" /> Try again
        </button>
        <Link href="/dashboard" className="inline-flex h-10 items-center rounded-xl px-4 text-sm font-semibold text-ink-soft ring-1 ring-line hover:bg-canvas">
          Dashboard
        </Link>
      </div>
    </div>
  );
}
