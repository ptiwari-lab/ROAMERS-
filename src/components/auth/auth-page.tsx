import { safeNextPath } from "@/lib/auth";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { SetupRequired } from "@/components/setup-required";
import { AuthForm } from "./auth-form";

export async function AuthPage({
  mode,
  searchParams,
}: {
  mode: "login" | "signup";
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  if (!isSupabaseConfigured) return <SetupRequired compact />;
  const sp = await searchParams;
  const next = safeNextPath(sp.next);
  const notice =
    sp.error === "confirmation"
      ? "That confirmation link is invalid or has expired. Try logging in, or sign up again."
      : next.startsWith("/join")
        ? "Log in or create an account to join the trip you were invited to."
        : next.startsWith("/explore")
          ? "Log in or create a free account to browse public trips. We'll take you straight back to your search."
          : undefined;
  return <AuthForm mode={mode} next={next} notice={notice} />;
}

export function AuthPageSkeleton() {
  return (
    <div className="space-y-4">
      <div className="h-8 w-2/3 animate-pulse rounded bg-line/60" />
      <div className="h-4 w-full animate-pulse rounded bg-line/60" />
      <div className="mt-8 h-11 animate-pulse rounded-xl bg-line/60" />
      <div className="h-11 animate-pulse rounded-xl bg-line/60" />
      <div className="h-12 animate-pulse rounded-xl bg-line/60" />
    </div>
  );
}
