import type { ReactNode } from "react";
import Link from "next/link";
import { Logo } from "./logo";
import { NavLinks } from "./nav-links";

export function Sidebar({ footer }: { footer: ReactNode }) {
  return (
    <aside className="fixed inset-y-0 left-0 z-30 hidden w-64 flex-col border-r border-line bg-surface lg:flex">
      <div className="flex h-16 items-center px-6">
        <Logo href="/dashboard" />
      </div>
      <nav className="flex-1 space-y-1 px-3 py-4" aria-label="Main">
        <p className="px-3 pb-2 text-[11px] font-bold uppercase tracking-wider text-ink-muted">Workspace</p>
        <NavLinks variant="sidebar" />
      </nav>
      <div className="mx-3 mb-3 rounded-2xl bg-gradient-to-br from-coral-500 to-sun-400 p-4 text-white">
        <p className="text-sm font-extrabold">Plan your next escape</p>
        <p className="mt-1 text-xs text-white/90">Start a trip and invite your crew with one link.</p>
        <Link href="/trips/new" className="mt-3 inline-flex h-8 items-center rounded-lg bg-white px-3 text-xs font-bold text-coral-700 hover:bg-white/90">
          New trip
        </Link>
      </div>
      <div className="border-t border-line p-3">{footer}</div>
    </aside>
  );
}
