"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { safeNextPath } from "@/lib/auth";

export interface AuthFormState {
  error?: string;
  info?: string;
  email?: string;
  fullName?: string;
}

const NOT_CONFIGURED = "Supabase isn't configured yet. Add your keys to .env.local (see PROJECT_STATUS.md).";

export async function signIn(_prev: AuthFormState, formData: FormData): Promise<AuthFormState> {
  const email = String(formData.get("email") ?? "").trim();
  const password = String(formData.get("password") ?? "");
  const next = safeNextPath(formData.get("next"));
  if (!email || !password) return { error: "Enter your email and password.", email };

  const supabase = await createSupabaseServerClient();
  if (!supabase) return { error: NOT_CONFIGURED, email };

  const { error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) {
    const msg =
      error.code === "invalid_credentials"
        ? "Incorrect email or password."
        : error.code === "email_not_confirmed"
          ? "Please confirm your email first. Check your inbox for the link."
          : error.name === "AuthRetryableFetchError"
            ? "Couldn't reach the login server. Check your connection and Supabase URL."
            : `Couldn't log you in: ${error.message}`;
    return { error: msg, email };
  }
  redirect(next);
}

export async function signUp(_prev: AuthFormState, formData: FormData): Promise<AuthFormState> {
  const fullName = String(formData.get("fullName") ?? "").trim();
  const email = String(formData.get("email") ?? "").trim();
  const password = String(formData.get("password") ?? "");
  // New accounts go to the optional travel-interests step, unless they came from somewhere specific (e.g. an invite).
  const requested = safeNextPath(formData.get("next"));
  const next = requested === "/dashboard" ? "/onboarding" : requested;

  if (!fullName) return { error: "Tell us your name.", email, fullName };
  if (!/^\S+@\S+\.\S+$/.test(email)) return { error: "Enter a valid email address.", email, fullName };
  if (password.length < 8) return { error: "Password must be at least 8 characters.", email, fullName };

  const supabase = await createSupabaseServerClient();
  if (!supabase) return { error: NOT_CONFIGURED, email, fullName };

  const origin = await siteOrigin();
  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: {
      data: { full_name: fullName },
      emailRedirectTo: `${origin}/auth/callback?next=${encodeURIComponent(next)}`,
    },
  });
  if (error) {
    const msg =
      error.code === "user_already_exists"
        ? "An account with this email already exists. Try logging in."
        : error.code === "weak_password"
          ? "That password is too weak. Try a longer one."
          : error.name === "AuthRetryableFetchError"
            ? "Couldn't reach the signup server. Check your connection and Supabase URL."
            : error.message;
    return { error: msg, email, fullName };
  }

  // Email confirmation disabled → we already have a session.
  if (data.session) redirect(next);

  return {
    info: `We sent a confirmation link to ${email}. Open it to activate your account, then log in.`,
    email,
    fullName,
  };
}

export async function signOut() {
  const supabase = await createSupabaseServerClient();
  await supabase?.auth.signOut();
  redirect("/login");
}

async function siteOrigin() {
  if (process.env.NEXT_PUBLIC_SITE_URL) return process.env.NEXT_PUBLIC_SITE_URL.replace(/\/$/, "");
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "localhost:3000";
  const proto = h.get("x-forwarded-proto") ?? (host.startsWith("localhost") ? "http" : "https");
  return `${proto}://${host}`;
}
