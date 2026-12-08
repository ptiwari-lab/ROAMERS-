"use client";

import { useTransition } from "react";
import { CheckCheck, Loader2 } from "lucide-react";
import { markNotificationsRead } from "@/lib/actions/group";
import { Button } from "@/components/ui/button";

export function MarkAllRead() {
  const [pending, start] = useTransition();
  return (
    <Button variant="secondary" size="sm" disabled={pending} onClick={() => start(async () => void (await markNotificationsRead(null)))}>
      {pending ? <Loader2 className="size-4 animate-spin" /> : <CheckCheck className="size-4" />} Mark all as read
    </Button>
  );
}
