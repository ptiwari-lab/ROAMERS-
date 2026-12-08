import type { Member } from "@/lib/types";
import { cn, initials } from "@/lib/format";

export function Avatar({ member, size = "md", className }: { member: Member; size?: "sm" | "md" | "lg"; className?: string }) {
  const sizes = { sm: "size-7 text-[11px]", md: "size-9 text-xs", lg: "size-12 text-sm" };
  return (
    <span
      title={member.name}
      className={cn(
        "inline-flex shrink-0 items-center justify-center rounded-full font-bold ring-2 ring-surface",
        member.avatarClass,
        sizes[size],
        className,
      )}
    >
      {initials(member.name)}
    </span>
  );
}

export function AvatarStack({ members, max = 4 }: { members: Member[]; max?: number }) {
  const shown = members.slice(0, max);
  const extra = members.length - shown.length;
  return (
    <div className="flex -space-x-2">
      {shown.map((m) => (
        <Avatar key={m.id} member={m} size="sm" />
      ))}
      {extra > 0 && (
        <span className="inline-flex size-7 items-center justify-center rounded-full bg-canvas text-[11px] font-bold text-ink-soft ring-2 ring-surface">
          +{extra}
        </span>
      )}
    </div>
  );
}
