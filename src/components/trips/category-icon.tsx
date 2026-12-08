import { BedDouble, Car, Landmark, ShoppingBag, Sparkles, UtensilsCrossed, type LucideIcon } from "lucide-react";
import type { ExpenseCategory } from "@/lib/expenses/engine";
import { cn } from "@/lib/format";

export const CATEGORY_ICONS: Record<ExpenseCategory, LucideIcon> = {
  stay: BedDouble,
  transport: Car,
  food: UtensilsCrossed,
  activities: Landmark,
  shopping: ShoppingBag,
  other: Sparkles,
};

/** Soft tint per category (decorative; the label always accompanies it). */
export const CATEGORY_TINTS: Record<ExpenseCategory, string> = {
  stay: "bg-ocean-100 text-ocean-700 ring-ocean-200",
  transport: "bg-violet-100 text-violet-700 ring-violet-200",
  food: "bg-sun-100 text-sun-800 ring-sun-200",
  activities: "bg-brand-100 text-brand-800 ring-brand-200",
  shopping: "bg-coral-100 text-coral-700 ring-coral-200",
  other: "bg-ink/5 text-ink-soft ring-line",
};

export function CategoryIcon({ category, className }: { category: ExpenseCategory; className?: string }) {
  const Icon = CATEGORY_ICONS[category];
  return (
    <span className={cn("flex size-10 shrink-0 items-center justify-center rounded-xl ring-1 ring-inset", CATEGORY_TINTS[category], className)}>
      <Icon className="size-[18px]" aria-hidden />
    </span>
  );
}
