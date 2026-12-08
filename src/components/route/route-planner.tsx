"use client";

import { destinationFor, PHOTOS } from "@/lib/images";
import { Photo } from "@/components/media/photo";
import { useEffect, useRef, useState, useTransition } from "react";
import {
  AlertTriangle, ArrowDown, ArrowUp, Check, ChevronDown, Clock, Flag, GripVertical, Loader2, MapPin, Navigation, Pencil, Plus,
  StickyNote, Trash2, X,
} from "lucide-react";
import {
  dropStopIds, formatStay, legBetween, moveStopIds, SELECTABLE_MODES, sortedStops, stayMinutes,
  type Route, type RouteLeg, type RouteStop, type StopDetails, type TravelMode,
} from "@/lib/route";
import { cn, formatDateRange, tripLengthDays } from "@/lib/format";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import { LocalTime } from "@/components/ui/local-time";
import { MODE_META, modeShortLabel } from "./travel-modes";
import { StopDialog, type StopDialogState } from "./stop-dialog";

export type RouteResult = { ok: true } | { ok: false; error: string };

/** Backend for the planner: Supabase server actions (live) or in-memory (demo). */
export interface RouteApi {
  insertStop(afterId: string, details: StopDetails): Promise<RouteResult>;
  updateStop(id: string, details: StopDetails): Promise<RouteResult>;
  deleteStop(id: string): Promise<RouteResult>;
  reorder(ids: string[]): Promise<RouteResult>;
  setLegMode(legId: string, mode: TravelMode): Promise<RouteResult>;
}

type Busy = { key: string } | null;

export function RoutePlanner({
  route,
  api,
  canEdit,
  canRenameEndpoints,
  startDate,
  endDate,
  readOnlyReason,
}: {
  route: Route;
  api: RouteApi;
  canEdit: boolean;
  canRenameEndpoints: boolean;
  startDate: string;
  endDate: string;
  readOnlyReason?: string;
}) {
  const stops = sortedStops(route.stops);
  const [busy, setBusy] = useState<Busy>(null);
  const [error, setError] = useState<string | null>(null);
  const [dialog, setDialog] = useState<StopDialogState | null>(null);
  const [dialogError, setDialogError] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<RouteStop | null>(null);
  const [drag, setDrag] = useState<{ id: string; over: string | null } | null>(null);
  const [, startTransition] = useTransition();
  const locked = !canEdit || busy !== null;

  /** Runs one change at a time; errors surface in a banner (or the open dialog). */
  const run = (key: string, fn: () => Promise<RouteResult>, opts: { inDialog?: boolean; onOk?: () => void } = {}) => {
    setError(null);
    setDialogError(null);
    setBusy({ key });
    startTransition(async () => {
      let res: RouteResult;
      try {
        res = await fn();
      } catch {
        res = { ok: false, error: "Couldn't reach the server. Check your connection and try again." };
      }
      // Updates after an await need their own transition so they commit
      // together with the new route (otherwise the dialog would close a
      // frame before the refreshed route appears).
      startTransition(() => {
        if (res.ok) opts.onOk?.();
        else if (opts.inDialog) setDialogError(res.error);
        else setError(res.error);
        setBusy(null);
      });
    });
  };

  const openAdd = (afterIndex: number) => {
    const after = stops[afterIndex];
    const before = stops[afterIndex + 1];
    if (!after || !before) return;
    setDialogError(null);
    setDialog({ type: "add", afterId: after.id, afterName: after.name, beforeName: before.name });
  };

  const submitDialog = (details: StopDetails) => {
    if (!dialog) return;
    if (dialog.type === "add") {
      run("dialog", () => api.insertStop(dialog.afterId, details), { inDialog: true, onOk: () => setDialog(null) });
    } else {
      run("dialog", () => api.updateStop(dialog.stop.id, details), { inDialog: true, onOk: () => setDialog(null) });
    }
  };

  const move = (stop: RouteStop, dir: "up" | "down") => {
    const ids = moveStopIds(route, stop.id, dir);
    if (ids) run(`stop:${stop.id}`, () => api.reorder(ids));
  };

  const firstDeparture = stops[0]?.departureAt ?? null;
  const lastArrival = stops.at(-1)?.arrivalAt ?? null;
  const journeyMinutes = stayMinutes(firstDeparture, lastArrival);

  return (
    <div className="space-y-6">
      {/* Journey summary */}
      <Card className="p-5 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-ink-muted">Journey</p>
            <p className="mt-1 text-lg font-bold tracking-tight text-ink">
              {stops[0]?.name} → {stops.at(-1)?.name}
            </p>
            <p className="mt-0.5 text-sm text-ink-muted">
              {formatDateRange(startDate, endDate)} · {tripLengthDays(startDate, endDate)} days · {stops.length} stops ·{" "}
              {route.legs.length} {route.legs.length === 1 ? "leg" : "legs"}
              {journeyMinutes !== null && journeyMinutes > 0 && <> · {formatStay(journeyMinutes)} door to door</>}
            </p>
          </div>
          {busy && (
            <span className="inline-flex items-center gap-2 rounded-full bg-brand-50 px-3 py-1 text-xs font-semibold text-brand-700" role="status">
              <Loader2 className="size-3.5 animate-spin" /> Saving…
            </span>
          )}
        </div>
        <ol className="mt-5 flex items-center gap-1 overflow-x-auto pb-1 [scrollbar-width:thin]" aria-label="Route overview">
          {stops.map((s, i) => {
            const next = stops[i + 1];
            const leg = next ? legBetween(route, s.id, next.id) : undefined;
            const Icon = leg ? MODE_META[leg.travelMode].icon : null;
            return (
              <li key={s.id} className="flex shrink-0 items-center gap-1">
                <span
                  className={cn(
                    "rounded-full px-3 py-1.5 text-sm font-semibold",
                    s.kind === "origin" && "bg-ocean-500 text-white",
                    s.kind === "destination" && "bg-coral-600 text-white",
                    s.kind === "stop" && "bg-canvas text-ink ring-1 ring-inset ring-line",
                  )}
                >
                  {s.name}
                </span>
                {leg && Icon && (
                  <span className="flex items-center gap-1 px-1 text-ocean-600" title={MODE_META[leg.travelMode].label}>
                    <span className="w-3 border-t-2 border-dashed border-ocean-200" />
                    <Icon className="size-4" aria-label={MODE_META[leg.travelMode].label} />
                    <span className="w-3 border-t-2 border-dashed border-ocean-200" />
                  </span>
                )}
              </li>
            );
          })}
        </ol>
      </Card>

      {error && (
        <div role="alert" className="flex items-start gap-3 rounded-xl border border-rose-200 bg-rose-50 p-3.5 text-sm text-rose-900">
          <AlertTriangle className="mt-0.5 size-4 shrink-0" />
          <p className="flex-1">{error}</p>
          <button type="button" onClick={() => setError(null)} aria-label="Dismiss" className="text-rose-700 hover:text-rose-900">
            <X className="size-4" />
          </button>
        </div>
      )}
      {readOnlyReason && (
        <p className="rounded-xl border border-line bg-surface px-4 py-3 text-sm text-ink-muted">{readOnlyReason}</p>
      )}

      {/* Timeline */}
      <ol className="relative" aria-label="Itinerary">
        {stops.map((stop, i) => {
          const next = stops[i + 1];
          const leg = next ? legBetween(route, stop.id, next.id) : undefined;
          const isBusy = busy?.key === `stop:${stop.id}`;
          const draggable = canEdit && stop.kind === "stop" && !locked;
          const isDropTarget = drag && drag.over === stop.id && drag.id !== stop.id;
          return (
            <li key={stop.id}>
              <div className="grid grid-cols-[2.25rem_minmax(0,1fr)] gap-x-3 sm:grid-cols-[2.75rem_minmax(0,1fr)] sm:gap-x-4">
                {/* Node + rail */}
                <div className="flex flex-col items-center">
                  <span className={cn("w-0 flex-none border-l-2 border-dashed", i === 0 ? "h-4 border-transparent" : "h-4 border-ocean-300")} />
                  <StopNode stop={stop} index={i} />
                  <span className={cn("w-0 flex-1 border-l-2 border-dashed", next ? "border-ocean-300" : "border-transparent")} />
                </div>
                <div
                  className="pb-1"
                  onDragOver={(e) => {
                    if (!drag || stop.kind !== "stop") return;
                    e.preventDefault();
                    if (drag.over !== stop.id) setDrag({ ...drag, over: stop.id });
                  }}
                  onDrop={(e) => {
                    e.preventDefault();
                    if (!drag) return;
                    const ids = dropStopIds(route, drag.id, stop.id);
                    setDrag(null);
                    if (ids) run(`stop:${drag.id}`, () => api.reorder(ids));
                  }}
                >
                  <StopCard
                    stop={stop}
                    index={i}
                    total={stops.length}
                    canEdit={canEdit}
                    locked={locked}
                    busy={isBusy}
                    draggable={draggable}
                    dropTarget={!!isDropTarget}
                    onDragStart={() => setDrag({ id: stop.id, over: null })}
                    onDragEnd={() => setDrag(null)}
                    onEdit={() => {
                      setDialogError(null);
                      setDialog({ type: "edit", stop });
                    }}
                    onDelete={() => setConfirmDelete(stop)}
                    onMove={(dir) => move(stop, dir)}
                  />
                </div>
              </div>

              {leg && next && (
                <LegRow
                  leg={leg}
                  from={stop}
                  to={next}
                  canEdit={canEdit}
                  locked={locked}
                  busy={busy?.key === `leg:${leg.id}`}
                  onModeChange={(mode) => run(`leg:${leg.id}`, () => api.setLegMode(leg.id, mode))}
                  onAddStop={() => openAdd(i)}
                />
              )}
            </li>
          );
        })}
      </ol>

      {canEdit && stops.length >= 2 && (
        <Button
          variant="secondary"
          className="w-full border-dashed"
          disabled={locked}
          onClick={() => openAdd(stops.length - 2)}
        >
          <Plus className="size-4" /> Add a stop before {stops.at(-1)?.name}
        </Button>
      )}

      <StopDialog
        state={dialog}
        onClose={() => busy?.key !== "dialog" && setDialog(null)}
        onSubmit={submitDialog}
        pending={busy?.key === "dialog"}
        error={dialogError}
        canRenameEndpoints={canRenameEndpoints}
      />

      <Modal
        open={confirmDelete !== null}
        onClose={() => setConfirmDelete(null)}
        size="sm"
        title={`Remove ${confirmDelete?.name ?? "stop"}?`}
        description={
          confirmDelete ? (
            <>
              The route will go straight from the previous stop to the next one. This can&apos;t be undone.
            </>
          ) : undefined
        }
      >
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button variant="ghost" onClick={() => setConfirmDelete(null)}>
            Keep stop
          </Button>
          <Button
            className="bg-rose-600 hover:bg-rose-700 focus-visible:outline-rose-600"
            onClick={() => {
              const s = confirmDelete;
              setConfirmDelete(null);
              if (s) run(`stop:${s.id}`, () => api.deleteStop(s.id));
            }}
          >
            <Trash2 className="size-4" /> Remove stop
          </Button>
        </div>
      </Modal>
    </div>
  );
}

function StopNode({ stop, index }: { stop: RouteStop; index: number }) {
  if (stop.kind === "origin")
    return (
      <span className="flex size-9 items-center justify-center rounded-full bg-ocean-500 text-white shadow-sm ring-4 ring-canvas sm:size-11">
        <Navigation className="size-4 sm:size-[18px]" aria-hidden />
      </span>
    );
  if (stop.kind === "destination")
    return (
      <span className="flex size-9 items-center justify-center rounded-full bg-coral-600 text-white shadow-sm ring-4 ring-canvas sm:size-11">
        <Flag className="size-4 sm:size-[18px]" aria-hidden />
      </span>
    );
  return (
    <span className="flex size-9 items-center justify-center rounded-full bg-sun-400 text-sm font-extrabold text-navy-900 shadow-sm ring-4 ring-canvas sm:size-11">
      {index}
    </span>
  );
}

function StopCard({
  stop, index, total, canEdit, locked, busy, draggable, dropTarget, onDragStart, onDragEnd, onEdit, onDelete, onMove,
}: {
  stop: RouteStop;
  index: number;
  total: number;
  canEdit: boolean;
  locked: boolean;
  busy: boolean;
  draggable: boolean;
  dropTarget: boolean;
  onDragStart: () => void;
  onDragEnd: () => void;
  onEdit: () => void;
  onDelete: () => void;
  onMove: (dir: "up" | "down") => void;
}) {
  const intermediate = stop.kind === "stop";
  const stay = formatStay(stayMinutes(stop.arrivalAt, stop.departureAt));
  const label = stop.kind === "origin" ? "Origin" : stop.kind === "destination" ? "Destination" : `Stop ${index}`;
  // Only show a photo when it really is this place.
  const place = destinationFor(stop.name, stop.location);
  const photo = place ? { src: PHOTOS[place.key], alt: place.name } : null;

  return (
    <Card
      draggable={draggable}
      onDragStart={(e) => {
        e.dataTransfer.effectAllowed = "move";
        e.dataTransfer.setData("text/plain", stop.id);
        onDragStart();
      }}
      onDragEnd={onDragEnd}
      className={cn(
        "relative p-4 transition sm:p-5",
        stop.kind === "origin" && "border-ocean-200",
        stop.kind === "destination" && "border-coral-200 bg-coral-50/40",
        dropTarget && "ring-2 ring-ocean-400 ring-offset-2 ring-offset-canvas",
        busy && "opacity-60",
      )}
    >
      {busy && (
        <span className="absolute right-4 top-4" role="status" aria-label="Saving">
          <Loader2 className="size-4 animate-spin text-brand-600" />
        </span>
      )}
      <div className="flex flex-wrap items-start gap-x-2 gap-y-1">
        {draggable && (
          <span className="-ml-1 mt-0.5 hidden cursor-grab text-ink-muted/60 hover:text-ink-muted active:cursor-grabbing sm:block" title="Drag to reorder">
            <GripVertical className="size-5" aria-hidden />
          </span>
        )}
        <div className="min-w-0 flex-1">
          <p
            className={cn(
              "text-[11px] font-bold uppercase tracking-wider",
              stop.kind === "origin" ? "text-ocean-700" : stop.kind === "destination" ? "text-coral-700" : "text-sun-800",
            )}
          >
            {label}
          </p>
          <h3 className="mt-0.5 break-words text-lg font-bold tracking-tight text-ink">{stop.name}</h3>
          {stop.location && (
            <p className="mt-0.5 flex items-center gap-1.5 text-sm text-ink-muted">
              <MapPin className="size-3.5 shrink-0" /> <span className="truncate">{stop.location}</span>
            </p>
          )}
        </div>
        {photo && (
          <div className="relative h-16 w-24 shrink-0 overflow-hidden rounded-xl sm:h-20 sm:w-32">
            <Photo src={photo.src} alt={photo.alt} sizes="128px" />
          </div>
        )}
        {canEdit && !busy && (
          <div className="order-last -mb-1 flex w-full shrink-0 basis-full items-center justify-end border-t border-line pt-1 sm:order-none sm:-mr-2 sm:-mt-1 sm:mb-0 sm:w-auto sm:basis-auto sm:border-0 sm:pt-0">
            {intermediate && (
              <>
                <IconButton label={`Move ${stop.name} up`} disabled={locked || index <= 1} onClick={() => onMove("up")}>
                  <ArrowUp className="size-4" />
                </IconButton>
                <IconButton label={`Move ${stop.name} down`} disabled={locked || index >= total - 2} onClick={() => onMove("down")}>
                  <ArrowDown className="size-4" />
                </IconButton>
              </>
            )}
            <IconButton label={`Edit ${stop.name}`} disabled={locked} onClick={onEdit}>
              <Pencil className="size-4" />
            </IconButton>
            {intermediate && (
              <IconButton label={`Delete ${stop.name}`} disabled={locked} onClick={onDelete} danger>
                <Trash2 className="size-4" />
              </IconButton>
            )}
          </div>
        )}
      </div>

      <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2 text-sm sm:grid-cols-3">
        {stop.kind !== "origin" && (
          <TimeFact label="Arrive" iso={stop.arrivalAt} />
        )}
        {stop.kind !== "destination" && (
          <TimeFact label="Depart" iso={stop.departureAt} />
        )}
        {intermediate && (
          <div>
            <dt className="text-xs font-medium text-ink-muted">Stay</dt>
            <dd className="mt-0.5 font-semibold text-ink">
              {stay ? (
                <span className="inline-flex items-center gap-1 rounded-full bg-brand-50 px-2 py-0.5 text-xs font-semibold text-brand-800">
                  <Clock className="size-3" /> {stay}
                </span>
              ) : (
                <span className="font-normal text-ink-muted">—</span>
              )}
            </dd>
          </div>
        )}
      </dl>

      {stop.notes && (
        <p className="mt-3 flex gap-2 rounded-xl bg-canvas px-3 py-2.5 text-sm text-ink-soft">
          <StickyNote className="mt-0.5 size-3.5 shrink-0 text-ink-muted" />
          <span className="whitespace-pre-line">{stop.notes}</span>
        </p>
      )}
    </Card>
  );
}

function TimeFact({ label, iso }: { label: string; iso: string | null }) {
  return (
    <div>
      <dt className="text-xs font-medium text-ink-muted">{label}</dt>
      <dd className="mt-0.5 font-semibold text-ink">
        {iso ? <LocalTime iso={iso} format="short" /> : <span className="font-normal text-ink-muted">Not set</span>}
      </dd>
    </div>
  );
}

function LegRow({
  leg, from, to, canEdit, locked, busy, onModeChange, onAddStop,
}: {
  leg: RouteLeg;
  from: RouteStop;
  to: RouteStop;
  canEdit: boolean;
  locked: boolean;
  busy: boolean;
  onModeChange: (mode: TravelMode) => void;
  onAddStop: () => void;
}) {
  const meta = MODE_META[leg.travelMode];
  const travelMinutes = stayMinutes(from.departureAt, to.arrivalAt);
  const conflict = travelMinutes !== null && travelMinutes < 0;
  return (
    <div className="grid grid-cols-[2.25rem_minmax(0,1fr)] gap-x-3 sm:grid-cols-[2.75rem_minmax(0,1fr)] sm:gap-x-4">
      <div className="flex justify-center">
        <span
          className={cn(
            "w-0 border-l-2 border-brand-300",
            meta.line === "dashed" && "border-dashed",
            meta.line === "dotted" && "border-dotted",
          )}
        />
      </div>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2 py-3">
        <ModePicker value={leg.travelMode} disabled={!canEdit || locked} busy={busy} onChange={onModeChange} legLabel={`${from.name} to ${to.name}`} />
        <span className="text-xs text-ink-muted">
          {from.name} → {to.name}
          {travelMinutes !== null && travelMinutes >= 0 && <> · {formatStay(travelMinutes)}</>}
        </span>
        {conflict && (
          <span className="inline-flex items-center gap-1 text-xs font-medium text-amber-700">
            <AlertTriangle className="size-3.5" /> Arrives before it departs
          </span>
        )}
        {canEdit && (
          <button
            type="button"
            onClick={onAddStop}
            disabled={locked}
            className="inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold text-brand-700 ring-1 ring-inset ring-brand-200 transition hover:bg-brand-50 disabled:opacity-40 sm:ml-auto"
          >
            <Plus className="size-3.5" /> Add stop here
          </button>
        )}
      </div>
    </div>
  );
}

function ModePicker({
  value, disabled, busy, onChange, legLabel,
}: {
  value: TravelMode;
  disabled: boolean;
  busy: boolean;
  onChange: (mode: TravelMode) => void;
  legLabel: string;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const meta = MODE_META[value];

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <div className="relative" ref={ref}>
      <button
        type="button"
        disabled={disabled}
        onClick={() => setOpen((o) => !o)}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={`Travel mode from ${legLabel}: ${meta.label}. Change`}
        className="inline-flex items-center gap-2 rounded-full border border-line bg-surface py-1.5 pl-2 pr-3 text-sm font-semibold text-ink shadow-sm transition hover:border-ocean-300 disabled:cursor-default disabled:hover:border-line"
      >
        <span className="flex size-6 items-center justify-center rounded-full bg-ocean-50 text-ocean-600">
          {busy ? <Loader2 className="size-3.5 animate-spin" /> : <meta.icon className="size-3.5" />}
        </span>
        {modeShortLabel(value)}
        {!disabled && <ChevronDown className="size-3.5 text-ink-muted" />}
      </button>
      {open && (
        <div role="menu" className="absolute left-0 top-full z-20 mt-1.5 w-56 rounded-xl border border-line bg-surface p-1.5 shadow-lift">
          {SELECTABLE_MODES.map((m) => {
            const M = MODE_META[m];
            const selected = m === value;
            return (
              <button
                key={m}
                type="button"
                role="menuitemradio"
                aria-checked={selected}
                onClick={() => {
                  setOpen(false);
                  if (!selected) onChange(m);
                }}
                className={cn(
                  "flex w-full items-center gap-3 rounded-lg px-2.5 py-2 text-left text-sm",
                  selected ? "bg-brand-50 font-semibold text-brand-800" : "text-ink hover:bg-canvas",
                )}
              >
                <M.icon className={cn("size-4", selected ? "text-brand-600" : "text-ink-muted")} />
                <span className="flex-1">{M.label}</span>
                {selected && <Check className="size-4 text-brand-600" />}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

function IconButton({
  label, onClick, disabled, danger, children,
}: {
  label: string;
  onClick: () => void;
  disabled?: boolean;
  danger?: boolean;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={onClick}
      disabled={disabled}
      className={cn(
        "flex size-9 items-center justify-center rounded-lg text-ink-muted transition hover:bg-canvas disabled:opacity-30 disabled:hover:bg-transparent",
        danger ? "hover:text-rose-600" : "hover:text-ink",
      )}
    >
      {children}
    </button>
  );
}
