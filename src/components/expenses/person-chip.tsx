import { cn, initials } from "@/lib/format";
import type { ExpensePerson } from "@/lib/expenses/types";

export function PersonAvatar({ person, size = "sm", className }: { person: Pick<ExpensePerson, "name" | "avatarClass">; size?: "xs" | "sm" | "md"; className?: string }) {
  const sizes = { xs: "size-5 text-[9px]", sm: "size-7 text-[11px]", md: "size-9 text-xs" };
  return (
    <span
      aria-hidden
      className={cn("inline-flex shrink-0 items-center justify-center rounded-full font-bold ring-2 ring-surface", person.avatarClass, sizes[size], className)}
    >
      {initials(person.name)}
    </span>
  );
}
