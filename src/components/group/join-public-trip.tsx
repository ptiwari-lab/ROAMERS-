"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { CheckCircle2, Hourglass, Loader2, Send, UserPlus } from "lucide-react";
import { cancelJoinRequest, requestToJoin } from "@/lib/actions/group";
import { Card } from "@/components/ui/card";
import { Button, ButtonLink } from "@/components/ui/button";

export function JoinPublicTrip(p: {
  tripId: string;
  status: string;
  requestId: string | null;
  decisionNote: string | null;
  joinMode: "open" | "approval";
  full: boolean;
  needsAck: boolean;
}) {
  const router = useRouter();
  const [ack, setAck] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  if (p.status === "member") {
    return (
      <Card className="space-y-3 p-5">
        <p className="flex items-center gap-2 font-semibold text-brand-700">
          <CheckCircle2 className="size-5" /> You&apos;re on this trip
        </p>
        <ButtonLink href={`/trips/${p.tripId}`} className="w-full">
          Open trip
        </ButtonLink>
      </Card>
    );
  }
  if (p.requestId) {
    return (
      <Card className="space-y-3 p-5">
        <p className="flex items-center gap-2 font-semibold text-amber-800">
          <Hourglass className="size-5" /> {p.status === "waitlisted" ? "You're on the waitlist" : "Request sent"}
        </p>
        <p className="text-sm text-ink-muted">
          {p.status === "waitlisted" ? "The trip is full. The Team Leader can approve you if a place frees up." : "The Team Leader will approve or decline it. You'll get a notification."}
        </p>
        <Button
          variant="secondary"
          className="w-full"
          disabled={pending}
          onClick={() =>
            start(async () => {
              const res = await cancelJoinRequest(p.requestId!);
              if (!res.ok) setError(res.error);
            })
          }
        >
          Withdraw request
        </Button>
        {error && <p className="text-sm text-rose-700" role="alert">{error}</p>}
      </Card>
    );
  }
  if (p.status === "rejected") {
    return (
      <Card className="space-y-2 p-5">
        <p className="font-semibold text-ink">Your request was declined</p>
        {p.decisionNote && <p className="text-sm text-ink-soft">&ldquo;{p.decisionNote}&rdquo;</p>}
        <p className="text-sm text-ink-muted">You can&apos;t send another request to this trip.</p>
      </Card>
    );
  }

  const label = p.full ? "Join the waitlist" : p.joinMode === "open" ? "Join this trip" : "Ask to join";
  return (
    <Card className="p-5">
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          start(async () => {
            setError(null);
            const res = await requestToJoin(p.tripId, message, ack);
            if (!res.ok) return setError(res.error);
            if (res.data === "joined") router.push(`/trips/${p.tripId}`);
          });
        }}
      >
        <h2 className="font-semibold text-ink">{label}</h2>
        {p.full && <p className="text-sm text-amber-800">This trip is full. You can join the waitlist.</p>}
        <div>
          <label htmlFor="j-msg" className="block text-sm font-semibold text-ink">
            Message to the leader (optional)
          </label>
          <textarea
            id="j-msg"
            rows={3}
            maxLength={500}
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            className="mt-1.5 block w-full rounded-xl border border-line bg-surface px-3.5 py-2.5 text-[15px] text-ink shadow-sm focus:border-ocean-500 focus:outline-none focus:ring-4 focus:ring-ocean-100"
            placeholder="A line about yourself or your experience"
          />
        </div>
        {p.needsAck && (
          <label className="flex items-start gap-2 text-sm">
            <input type="checkbox" required className="mt-0.5 size-4 accent-coral-600" checked={ack} onChange={(e) => setAck(e.target.checked)} />
            I&apos;ve read the requirements and meet them.
          </label>
        )}
        {error && <p className="text-sm font-medium text-rose-700" role="alert">{error}</p>}
        <Button type="submit" className="w-full" disabled={pending || (p.needsAck && !ack)}>
          {pending ? <Loader2 className="size-4 animate-spin" /> : p.joinMode === "open" && !p.full ? <UserPlus className="size-4" /> : <Send className="size-4" />} {label}
        </Button>
        <p className="text-xs text-ink-muted">The leader sees your name and message, never your email.</p>
      </form>
    </Card>
  );
}
