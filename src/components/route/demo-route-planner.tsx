"use client";

import { useMemo, useRef, useState } from "react";
import { FlaskConical, RotateCcw } from "lucide-react";
import {
  deleteStop, insertStopAfter, reorderStops, RouteError, setLegMode, updateStopDetails, type Route,
} from "@/lib/route";
import { RoutePlanner, type RouteApi, type RouteResult } from "./route-planner";

/**
 * Demo route planner: the same UI and the same route rules as real trips,
 * applied in memory. Nothing is sent to Supabase; a refresh resets it.
 */
export function DemoRoutePlanner({ initial, startDate, endDate }: { initial: Route; startDate: string; endDate: string }) {
  const [route, setRoute] = useState(initial);
  const routeRef = useRef(route);
  const counter = useRef(0);
  const changed = route !== initial;

  const api = useMemo<RouteApi>(() => {
    const apply = async (fn: (r: Route) => Route): Promise<RouteResult> => {
      try {
        const next = fn(routeRef.current);
        routeRef.current = next;
        setRoute(next);
        return { ok: true };
      } catch (e) {
        return { ok: false, error: e instanceof RouteError ? e.message : "Something went wrong." };
      }
    };
    return {
      insertStop: (afterId, details) => apply((r) => insertStopAfter(r, afterId, details, `demo-stop-${++counter.current}`)),
      updateStop: (id, details) => apply((r) => updateStopDetails(r, id, details)),
      deleteStop: (id) => apply((r) => deleteStop(r, id)),
      reorder: (ids) => apply((r) => reorderStops(r, ids)),
      setLegMode: (legId, mode) => apply((r) => setLegMode(r, legId, mode)),
    };
  }, []);

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 rounded-2xl border border-violet-200 bg-violet-50/70 px-4 py-3 text-sm text-violet-900 sm:flex-row sm:items-center">
        <FlaskConical className="hidden size-4 shrink-0 text-violet-600 sm:block" />
        <p className="flex-1">
          <span className="font-semibold">Try it:</span> click <span className="font-semibold">Add stop here</span> between Jaipur and
          Pushkar to insert Ajmer. Demo changes stay in this browser tab and are <span className="font-semibold">not saved</span>.
        </p>
        {changed && (
          <button
            type="button"
            onClick={() => {
              routeRef.current = initial;
              setRoute(initial);
            }}
            className="inline-flex items-center gap-1.5 self-start rounded-lg px-2 py-1 font-semibold text-violet-700 hover:bg-violet-100 sm:self-auto"
          >
            <RotateCcw className="size-3.5" /> Reset demo
          </button>
        )}
      </div>
      <RoutePlanner route={route} api={api} canEdit canRenameEndpoints startDate={startDate} endDate={endDate} />
    </div>
  );
}
