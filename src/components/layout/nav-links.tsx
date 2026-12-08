"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Suspense, useEffect, useRef, type ReactNode } from "react";
import { cn } from "@/lib/format";
import { isActive, primaryNav } from "./nav-items";

export type NavVariant = "sidebar" | "drawer" | "tabbar";

export function NavBadge({ children }: { children: ReactNode }) {
  return (
    <span className="rounded-full bg-violet-50 px-1.5 py-0.5 text-[10px] font-semibold text-violet-700 ring-1 ring-inset ring-violet-200">
      {children}
    </span>
  );
}

function NavList({ pathname, variant }: { pathname: string | null; variant: NavVariant }) {
  return (
    <>
      {primaryNav.filter((item) => (variant === "tabbar" ? item.tab : !item.tabOnly)).map((item) => {
        const active = pathname !== null && isActive(pathname, item);
        if (variant === "tabbar") {
          return (
            <Link
              key={item.href}
              href={item.href}
              aria-current={active ? "page" : undefined}
              className={cn("flex flex-col items-center gap-1 py-2 text-[11px] font-semibold", active ? "text-ocean-700" : "text-ink-muted")}
            >
              <span className={cn("flex h-7 w-12 items-center justify-center rounded-full transition-colors", active && "bg-ocean-50")}>
                <item.icon className="size-5" />
              </span>
              {item.short ?? item.label}
            </Link>
          );
        }
        const drawer = variant === "drawer";
        return (
          <Link
            key={item.href}
            href={item.href}
            aria-current={active ? "page" : undefined}
            className={cn(
              "group flex items-center gap-3 rounded-xl px-3 font-semibold transition-colors",
              drawer ? "py-3 text-[15px]" : "py-2.5 text-sm",
              active ? "bg-ocean-500 text-white shadow-sm" : "text-ink-soft hover:bg-canvas hover:text-ink",
            )}
          >
            <item.icon className={cn(drawer ? "size-5" : "size-[18px]", active ? "text-white" : "text-ink-muted group-hover:text-ink-soft")} />
            <span className="flex-1">{item.label}</span>
            {item.badge && <NavBadge>{item.badge}</NavBadge>}
          </Link>
        );
      })}
    </>
  );
}

function ActiveNavList({ variant }: { variant: NavVariant }) {
  return <NavList pathname={usePathname()} variant={variant} />;
}

/**
 * Nav links whose active state comes from the URL. The links prerender
 * statically; the highlight streams in (required by Cache Components on
 * dynamic routes).
 */
export function NavLinks({ variant }: { variant: NavVariant }) {
  return (
    <Suspense fallback={<NavList pathname={null} variant={variant} />}>
      <ActiveNavList variant={variant} />
    </Suspense>
  );
}

function PathWatcher({ onChange }: { onChange: () => void }) {
  const pathname = usePathname();
  const first = useRef(true);
  const cb = useRef(onChange);
  useEffect(() => {
    cb.current = onChange;
  });
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    cb.current();
  }, [pathname]);
  return null;
}

/** Calls `onChange` after client-side navigation. */
export function OnNavigate({ onChange }: { onChange: () => void }) {
  return (
    <Suspense fallback={null}>
      <PathWatcher onChange={onChange} />
    </Suspense>
  );
}
