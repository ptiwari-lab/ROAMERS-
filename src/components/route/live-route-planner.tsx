"use client";

import { useMemo } from "react";
import type { Route } from "@/lib/route";
import { deleteStop, insertStop, reorderStops, setLegMode, updateStop } from "@/lib/actions/trips";
import { RoutePlanner, type RouteApi } from "./route-planner";

/** Route planner backed by Supabase. Each change is one transactional RPC; the page re-renders with fresh data. */
export function LiveRoutePlanner({
  tripId,
  route,
  canEdit,
  isAdmin,
  startDate,
  endDate,
}: {
  tripId: string;
  route: Route;
  canEdit: boolean;
  isAdmin: boolean;
  startDate: string;
  endDate: string;
}) {
  const api = useMemo<RouteApi>(
    () => ({
      insertStop: (afterId, details) => insertStop(tripId, afterId, details),
      updateStop: (id, details) => updateStop(tripId, id, details),
      deleteStop: (id) => deleteStop(tripId, id),
      reorder: (ids) => reorderStops(tripId, ids),
      setLegMode: (legId, mode) => setLegMode(tripId, legId, mode),
    }),
    [tripId],
  );

  return (
    <RoutePlanner
      route={route}
      api={api}
      canEdit={canEdit}
      canRenameEndpoints={isAdmin}
      startDate={startDate}
      endDate={endDate}
      readOnlyReason={canEdit ? undefined : "This trip is closed, so its itinerary is read-only."}
    />
  );
}
