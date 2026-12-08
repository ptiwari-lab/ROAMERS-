"use client";

import { useState, useTransition } from "react";
import { Check, Copy, Link2, RefreshCw } from "lucide-react";
import { regenerateInviteCode } from "@/lib/actions/trips";
import { useIsClient } from "@/hooks/use-is-client";
import { Card, CardHeader } from "@/components/ui/card";
import { Button } from "@/components/ui/button";

export function InvitePanel({ tripId, code, isAdmin, closed }: { tripId: string; code: string; isAdmin: boolean; closed: boolean }) {
  const isClient = useIsClient();
  const origin = isClient ? window.location.origin : "";
  const link = `${origin}/join/${code}`;
  const [copied, setCopied] = useState<"link" | "code" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const copy = async (what: "link" | "code") => {
    try {
      await navigator.clipboard.writeText(what === "link" ? link : code);
      setCopied(what);
      setTimeout(() => setCopied(null), 1800);
    } catch {
      setError("Couldn't access the clipboard. Select the text and copy it manually.");
    }
  };

  const rotate = () => {
    if (!confirm("Generate a new invite code? The current link and code will stop working.")) return;
    setError(null);
    startTransition(async () => {
      const res = await regenerateInviteCode(tripId);
      if (!res.ok) setError(res.error);
    });
  };

  if (closed) {
    return (
      <Card>
        <CardHeader title="Invite friends" description="This trip is closed, so nobody new can join." />
        <div className="p-5 sm:p-6" />
      </Card>
    );
  }

  return (
    <Card>
      <CardHeader title="Invite friends" description="Anyone with this link or code can join after signing in." />
      <div className="space-y-4 p-5 sm:p-6">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-ink-muted">Invite code</p>
          <div className="mt-1.5 flex items-center gap-2">
            <code className="flex-1 rounded-xl border border-line bg-canvas px-4 py-2.5 font-mono text-lg font-semibold tracking-[0.25em] text-ink">
              {code}
            </code>
            <Button variant="secondary" onClick={() => copy("code")} aria-label="Copy invite code">
              {copied === "code" ? <Check className="size-4 text-brand-600" /> : <Copy className="size-4" />}
            </Button>
          </div>
        </div>
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-ink-muted">Shareable link</p>
          <div className="mt-1.5 flex items-center gap-2">
            <p className="min-w-0 flex-1 truncate rounded-xl border border-line bg-canvas px-4 py-2.5 text-sm text-ink-soft">
              {isClient ? link : `/join/${code}`}
            </p>
            <Button onClick={() => copy("link")}>
              {copied === "link" ? <Check className="size-4" /> : <Link2 className="size-4" />}
              {copied === "link" ? "Copied" : "Copy link"}
            </Button>
          </div>
        </div>
        {error && <p className="text-sm text-rose-600">{error}</p>}
        {isAdmin && (
          <button
            type="button"
            onClick={rotate}
            disabled={pending}
            className="inline-flex items-center gap-1.5 text-sm font-semibold text-ink-muted hover:text-ink disabled:opacity-50"
          >
            <RefreshCw className={`size-3.5 ${pending ? "animate-spin" : ""}`} /> Generate a new code
          </button>
        )}
      </div>
    </Card>
  );
}
