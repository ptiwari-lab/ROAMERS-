import { Badge } from "@/components/ui/badge";

export function StatusBadge({ t }: { t: { my_status: string; registration_open: boolean; spots_left: number | null; join_mode: string } }) {
  if (t.my_status === "member") return <Badge tone="brand">You&apos;re going</Badge>;
  if (t.my_status === "pending") return <Badge tone="amber">Request pending</Badge>;
  if (t.my_status === "waitlisted") return <Badge tone="amber">On the waitlist</Badge>;
  if (t.my_status === "rejected") return <Badge>Request declined</Badge>;
  if (!t.registration_open) return <Badge>Registration closed</Badge>;
  if (t.spots_left === 0) return <Badge tone="amber">Full · waitlist</Badge>;
  return <Badge>{t.join_mode === "open" ? "Open to join" : "Approval required"}</Badge>;
}
