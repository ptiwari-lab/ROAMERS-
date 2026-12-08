import Link from "next/link";
import { cn } from "@/lib/format";

export const BRAND = "ROAMERS";
export const TAGLINE = "Find your people. Discover places. Make memories.";

/**
 * The ROAMERS mark: a sun rising over two peaks with a winding trail —
 * travel and togetherness rather than money. Pure SVG, so it is crisp at any size.
 */
export function LogoMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 40 40" className={cn("size-9 shrink-0", className)} aria-hidden>
      <rect width="40" height="40" rx="12" fill="#202B46" />
      <circle cx="26.5" cy="14" r="5.5" fill="#FFC857" />
      <path d="M4 32 L15 15.5 L21 24 L25.5 18.5 L36 32 Z" fill="#FF6B5E" />
      <path d="M4 32 L15 15.5 L19.2 21.6 L13 32 Z" fill="#E85A4E" />
      <path d="M17 32 L25.5 18.5 L36 32 Z" fill="#3478F6" />
      <path d="M9 35.5c5-2.6 9.5-1.2 13.5-2.6 3.2-1.1 5.6-2.8 9.5-2.4" stroke="#20BFA9" strokeWidth="2.2" strokeLinecap="round" fill="none" strokeDasharray="0.1 4" />
    </svg>
  );
}

export function Wordmark({ light = false, className }: { light?: boolean; className?: string }) {
  return (
    <span className={cn("font-display text-[22px] font-extrabold leading-none tracking-[0.14em]", light ? "text-white" : "text-ink", className)}>
      ROAM<span className={light ? "text-sun-300" : "text-coral-500"}>E</span>RS
    </span>
  );
}

export function Logo({ href = "/", className, light = false }: { href?: string; className?: string; light?: boolean }) {
  return (
    <Link href={href} className={cn("inline-flex items-center gap-2.5", className)} aria-label={`${BRAND} home`}>
      <LogoMark />
      <Wordmark light={light} />
    </Link>
  );
}
