import "server-only";
import { cache } from "react";
import { redirect } from "next/navigation";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/supabase/config";

export interface SessionUser {
  id: string;
  email: string;
  fullName: string | null;
}

/** The verified signed-in user (checked with Supabase Auth), or null. Cached per request. */
export const getCurrentUser = cache(async (): Promise<SessionUser | null> => {
  const supabase = await createSupabaseServerClient();
  if (!supabase) return null;
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;
  const meta = user.user_metadata as { full_name?: string } | undefined;
  return { id: user.id, email: user.email ?? "", fullName: meta?.full_name?.trim() || null };
});

/** Use at the top of protected pages. Redirects to /setup or /login when needed. */
export async function requireUser(nextPath: string): Promise<SessionUser> {
  if (!isSupabaseConfigured) redirect("/setup");
  const user = await getCurrentUser();
  if (!user) redirect(`/login?next=${encodeURIComponent(nextPath)}`);
  return user;
}

/** Only allow same-site relative redirect targets. */
export function safeNextPath(next: unknown, fallback = "/dashboard") {
  if (typeof next !== "string" || !next.startsWith("/") || next.startsWith("//") || next.startsWith("/\\")) return fallback;
  return next;
}
