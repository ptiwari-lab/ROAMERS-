import "server-only";
import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { getTripDetail } from "./queries";

/**
 * Resolves the route's trip for the signed-in user. Unknown IDs and trips
 * the user isn't an active member of both give a 404, so guessing IDs
 * reveals nothing (RLS returns no row either way).
 */
export async function loadTrip(params: Promise<{ tripId: string }>, subpath = "") {
  const { tripId } = await params;
  const user = await requireUser(`/trips/${tripId}${subpath}`);
  const detail = await getTripDetail(tripId, user.id);
  if (!detail) notFound();
  return { ...detail, user };
}
