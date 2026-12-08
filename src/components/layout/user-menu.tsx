import Link from "next/link";
import { Bell, Database, Heart, LogOut } from "lucide-react";
import { getCurrentUser } from "@/lib/auth";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { signOut } from "@/lib/actions/auth";
import { avatarClassFor } from "@/lib/members";
import { cn, initials } from "@/lib/format";
import { ButtonLink } from "@/components/ui/button";
import { getUnreadCount } from "@/lib/data/group";

/** Sidebar/drawer footer: signed-in user + sign out, or auth links. Reads cookies → render inside <Suspense>. */
export async function UserMenu() {
  if (!isSupabaseConfigured) {
    return (
      <Link
        href="/setup"
        className="block rounded-2xl border border-amber-200 bg-amber-50 p-3.5 hover:border-amber-300"
      >
        <span className="flex items-center gap-2 text-sm font-semibold text-amber-900">
          <Database className="size-4" /> Database not connected
        </span>
        <span className="mt-1 block text-xs leading-relaxed text-amber-800">
          Demo only. See setup steps →
        </span>
      </Link>
    );
  }

  const user = await getCurrentUser();
  if (!user) {
    return (
      <div className="flex gap-2">
        <ButtonLink
          href="/login"
          variant="secondary"
          size="sm"
          className="flex-1"
        >
          Log in
        </ButtonLink>
        <ButtonLink href="/signup" size="sm" className="flex-1">
          Sign up
        </ButtonLink>
      </div>
    );
  }

  const name = user.fullName ?? user.email.split("@")[0]!;
  const unread = await getUnreadCount();
  return (
    <div className="space-y-1">
      <Link
        href="/notifications"
        className="flex items-center gap-3 rounded-xl px-3 py-2 text-sm font-medium text-ink-soft hover:bg-canvas hover:text-ink"
      >
        <Bell className="size-[18px] text-ink-muted" />
        <span className="flex-1">Notifications</span>
        {unread > 0 && (
          <span
            className="rounded-full bg-rose-600 px-1.5 py-0.5 text-[11px] font-bold text-white"
            aria-label={`${unread} unread`}
          >
            {unread >= 100 ? "99+" : unread}
          </span>
        )}
      </Link>
      <Link
        href="/profile"
        className="flex items-center gap-3 rounded-xl px-3 py-2 text-sm font-medium text-ink-soft hover:bg-canvas hover:text-ink"
      >
        <Heart className="size-[18px] text-ink-muted" />
        <span className="flex-1">Travel interests</span>
      </Link>
      <div className="flex items-center gap-3 rounded-xl px-2 py-1.5">
        <span
          className={cn(
            "inline-flex size-9 shrink-0 items-center justify-center rounded-full text-xs font-bold",
            avatarClassFor(user.id),
          )}
        >
          {initials(name)}
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-semibold text-ink">{name}</p>
          <p className="truncate text-xs text-ink-muted">{user.email}</p>
        </div>
        <form action={signOut}>
          <button
            type="submit"
            className="flex size-9 items-center justify-center rounded-xl text-ink-muted hover:bg-canvas hover:text-ink"
            aria-label="Log out"
            title="Log out"
          >
            <LogOut className="size-[18px]" />
          </button>
        </form>
      </div>
    </div>
  );
}

export function UserMenuSkeleton() {
  return (
    <div className="flex items-center gap-3 px-2 py-1.5">
      <span className="size-9 animate-pulse rounded-full bg-canvas" />
      <div className="flex-1 space-y-1.5">
        <div className="h-3 w-24 animate-pulse rounded bg-canvas" />
        <div className="h-2.5 w-32 animate-pulse rounded bg-canvas" />
      </div>
    </div>
  );
}
