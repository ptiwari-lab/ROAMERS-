"use client";

import { useActionState } from "react";
import { AlertTriangle, ArrowRight, Loader2 } from "lucide-react";
import { joinTripAction, type JoinFormState } from "@/lib/actions/trips";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/field";

/** With `code` set, renders a one-click confirm button; otherwise a code entry form. */
export function JoinForm({ code, label = "Join trip" }: { code?: string; label?: string }) {
  const [state, action, pending] = useActionState<JoinFormState, FormData>(joinTripAction, {});
  return (
    <form action={action} className="space-y-4">
      {code ? (
        <input type="hidden" name="code" value={code} />
      ) : (
        <div>
          <label htmlFor="code" className="block text-sm font-semibold text-ink">
            Invite code
          </label>
          <Input
            id="code"
            name="code"
            required
            autoComplete="off"
            autoCapitalize="characters"
            spellCheck={false}
            maxLength={14}
            placeholder="e.g. K7MQ2XWP9A"
            className="mt-1.5 font-mono text-lg uppercase tracking-[0.2em]"
          />
          <p className="mt-1.5 text-xs text-ink-muted">10 letters and numbers, shared by a trip admin.</p>
        </div>
      )}
      {state.error && (
        <div role="alert" className="flex gap-3 rounded-xl border border-rose-200 bg-rose-50 p-3.5 text-sm text-rose-900">
          <AlertTriangle className="mt-0.5 size-4 shrink-0" />
          <p>{state.error}</p>
        </div>
      )}
      <Button type="submit" size="lg" className="w-full" disabled={pending}>
        {pending && <Loader2 className="size-4 animate-spin" />}
        {label}
        {!pending && <ArrowRight className="size-4" />}
      </Button>
    </form>
  );
}
