"use client";

import Link from "next/link";
import { useActionState } from "react";
import { AlertTriangle, Loader2, MailCheck } from "lucide-react";
import { signIn, signUp, type AuthFormState } from "@/lib/actions/auth";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/field";

export function AuthForm({ mode, next, notice }: { mode: "login" | "signup"; next: string; notice?: string }) {
  const [state, action, pending] = useActionState<AuthFormState, FormData>(mode === "login" ? signIn : signUp, {});
  const isSignup = mode === "signup";
  const nextQuery = next !== "/dashboard" ? `?next=${encodeURIComponent(next)}` : "";

  if (state.info) {
    return (
      <div className="text-center">
        <span className="mx-auto flex size-12 items-center justify-center rounded-2xl bg-brand-50 text-brand-600">
          <MailCheck className="size-6" />
        </span>
        <h1 className="mt-5 text-2xl font-extrabold tracking-tight text-ink">Check your inbox</h1>
        <p className="mt-2 text-ink-soft">{state.info}</p>
        <Link href={`/login${nextQuery}`} className="mt-6 inline-block text-sm font-semibold text-ocean-700 hover:underline">
          Back to log in
        </Link>
      </div>
    );
  }

  return (
    <>
      <h1 className="text-[30px] font-extrabold tracking-tight text-ink">{isSignup ? "Create your account" : "Welcome back"}</h1>
      <p className="mt-2 text-ink-soft">
        {isSignup ? "Start planning trips and splitting costs with friends." : "Log in to see your trips."}
      </p>

      {notice && !state.error && (
        <p className="mt-6 rounded-xl border border-line bg-surface px-4 py-3 text-sm text-ink-soft">{notice}</p>
      )}

      <form action={action} className="mt-8 space-y-5" noValidate>
        <input type="hidden" name="next" value={next} />
        {isSignup && (
          <Field label="Full name" htmlFor="fullName">
            <Input id="fullName" name="fullName" autoComplete="name" defaultValue={state.fullName} required placeholder="Riya Sharma" />
          </Field>
        )}
        <Field label="Email" htmlFor="email">
          <Input id="email" name="email" type="email" autoComplete="email" defaultValue={state.email} required placeholder="you@example.com" />
        </Field>
        <Field label="Password" htmlFor="password" hint={isSignup ? "At least 8 characters." : undefined}>
          <Input
            id="password"
            name="password"
            type="password"
            autoComplete={isSignup ? "new-password" : "current-password"}
            minLength={isSignup ? 8 : undefined}
            required
          />
        </Field>

        {state.error && (
          <div role="alert" className="flex gap-3 rounded-xl border border-rose-200 bg-rose-50 p-3.5 text-sm text-rose-900">
            <AlertTriangle className="mt-0.5 size-4 shrink-0" />
            <p>{state.error}</p>
          </div>
        )}

        <Button type="submit" size="lg" className="w-full" disabled={pending}>
          {pending && <Loader2 className="size-4 animate-spin" />}
          {isSignup ? "Create account" : "Log in"}
        </Button>
      </form>

      <p className="mt-6 text-center text-sm text-ink-muted">
        {isSignup ? "Already have an account? " : "New to ROAMERS? "}
        <Link href={`${isSignup ? "/login" : "/signup"}${nextQuery}`} className="font-semibold text-ocean-700 hover:underline">
          {isSignup ? "Log in" : "Create an account"}
        </Link>
      </p>
    </>
  );
}
