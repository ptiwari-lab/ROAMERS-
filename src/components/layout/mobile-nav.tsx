"use client";

import { useEffect, useState, type ReactNode } from "react";
import { Menu, X } from "lucide-react";
import { cn } from "@/lib/format";
import { Logo } from "./logo";
import { NavLinks, OnNavigate } from "./nav-links";

export function MobileTopBar({ footer }: { footer: ReactNode }) {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("keydown", onKey);
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = "";
    };
  }, [open]);

  return (
    <>
      <OnNavigate onChange={() => setOpen(false)} />
      <header className="sticky top-0 z-30 flex h-14 items-center justify-between border-b border-line bg-canvas/85 px-4 backdrop-blur lg:hidden">
        <Logo href="/dashboard" />
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="flex size-10 items-center justify-center rounded-xl text-ink hover:bg-ink/5"
          aria-label="Open menu"
          aria-expanded={open}
        >
          <Menu className="size-5" />
        </button>
      </header>

      {/* Kept mounted (hidden) so the streamed user footer isn't re-requested. */}
      <div className={cn("fixed inset-0 z-50 lg:hidden", !open && "hidden")} role="dialog" aria-modal="true" aria-label="Navigation">
        <button className="absolute inset-0 bg-ink/30 backdrop-blur-sm" aria-label="Close menu" onClick={() => setOpen(false)} />
        <div className="absolute inset-y-0 right-0 flex w-[min(20rem,85vw)] flex-col bg-surface shadow-lift">
          <div className="flex h-14 items-center justify-between border-b border-line px-4">
            <Logo href="/dashboard" />
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="flex size-10 items-center justify-center rounded-xl text-ink hover:bg-ink/5"
              aria-label="Close menu"
            >
              <X className="size-5" />
            </button>
          </div>
          <nav className="flex-1 space-y-1 p-3" aria-label="Main">
            <NavLinks variant="drawer" />
          </nav>
          <div className="border-t border-line p-3">{footer}</div>
        </div>
      </div>
    </>
  );
}

/** Bottom tab bar for thumb-reach navigation on phones. */
export function MobileTabBar() {
  return (
    <nav
      className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-surface/95 pb-[env(safe-area-inset-bottom)] backdrop-blur lg:hidden"
      aria-label="Quick"
    >
      <div className="mx-auto grid max-w-md grid-cols-4">
        <NavLinks variant="tabbar" />
      </div>
    </nav>
  );
}
