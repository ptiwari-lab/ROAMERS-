"use client";

import { useState } from "react";
import { AlertTriangle, Loader2 } from "lucide-react";
import type { RouteStop, StopDetails } from "@/lib/route";
import { Modal } from "@/components/ui/modal";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/field";

/** ISO → value for <input type="datetime-local"> in the viewer's time zone. */
export function toLocalInput(iso: string | null) {
  if (!iso) return "";
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** datetime-local value (viewer's zone) → ISO instant, so everyone sees the same moment. */
function fromLocalInput(v: string) {
  return v ? new Date(v).toISOString() : "";
}

export type StopDialogState =
  | { type: "add"; afterId: string; afterName: string; beforeName: string }
  | { type: "edit"; stop: RouteStop };

export function StopDialog({
  state,
  onClose,
  onSubmit,
  pending,
  error,
  canRenameEndpoints,
}: {
  state: StopDialogState | null;
  onClose: () => void;
  onSubmit: (details: StopDetails) => void;
  pending: boolean;
  error: string | null;
  canRenameEndpoints: boolean;
}) {
  return (
    <Modal
      open={state !== null}
      onClose={onClose}
      title={state?.type === "edit" ? `Edit ${state.stop.name}` : "Add a stop"}
      description={
        state?.type === "add" ? (
          <>
            Between <span className="font-semibold text-ink">{state.afterName}</span> and{" "}
            <span className="font-semibold text-ink">{state.beforeName}</span>. Travel to and from it starts with the mode of the leg it
            splits; you can change it afterwards.
          </>
        ) : state?.type === "edit" && state.stop.kind !== "stop" ? (
          state.stop.kind === "origin" ? "This is where the journey starts." : "This is where the journey ends."
        ) : undefined
      }
    >
      {state && (
        <StopForm
          key={state.type === "edit" ? state.stop.id : `add-${state.afterId}`}
          stop={state.type === "edit" ? state.stop : null}
          onCancel={onClose}
          onSubmit={onSubmit}
          pending={pending}
          error={error}
          canRename={state.type === "add" || state.stop.kind === "stop" || canRenameEndpoints}
        />
      )}
    </Modal>
  );
}

function StopForm({
  stop,
  onCancel,
  onSubmit,
  pending,
  error,
  canRename,
}: {
  stop: RouteStop | null;
  onCancel: () => void;
  onSubmit: (details: StopDetails) => void;
  pending: boolean;
  error: string | null;
  canRename: boolean;
}) {
  const kind = stop?.kind ?? "stop";
  const [name, setName] = useState(stop?.name ?? "");
  const [location, setLocation] = useState(stop?.location ?? "");
  const [arrival, setArrival] = useState(toLocalInput(stop?.arrivalAt ?? null));
  const [departure, setDeparture] = useState(toLocalInput(stop?.departureAt ?? null));
  const [notes, setNotes] = useState(stop?.notes ?? "");
  const [localError, setLocalError] = useState<string | null>(null);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return setLocalError("Give the stop a name.");
    if (arrival && departure && departure < arrival) return setLocalError("Departure can't be before arrival.");
    setLocalError(null);
    onSubmit({
      name,
      location,
      // Origin has no arrival and destination no departure in the planner.
      arrivalAt: kind === "origin" ? "" : fromLocalInput(arrival),
      departureAt: kind === "destination" ? "" : fromLocalInput(departure),
      notes,
    });
  };

  const shownError = localError ?? error;

  return (
    <form onSubmit={submit} className="space-y-4" noValidate>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field
          label="Stop name"
          htmlFor="stop-name"
          hint={canRename ? undefined : `Only trip admins can rename the ${kind}.`}
        >
          <Input
            id="stop-name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="e.g. Ajmer"
            maxLength={120}
            required
            disabled={!canRename}
            autoFocus={canRename}
          />
        </Field>
        <Field label="Location" htmlFor="stop-location" hint="Optional: area, station or address.">
          <Input
            id="stop-location"
            value={location}
            onChange={(e) => setLocation(e.target.value)}
            placeholder="e.g. Ajmer Junction"
            maxLength={200}
          />
        </Field>
        {kind !== "origin" && (
          <Field label="Planned arrival" htmlFor="stop-arrival">
            <Input id="stop-arrival" type="datetime-local" value={arrival} onChange={(e) => setArrival(e.target.value)} />
          </Field>
        )}
        {kind !== "destination" && (
          <Field label="Planned departure" htmlFor="stop-departure">
            <Input
              id="stop-departure"
              type="datetime-local"
              value={departure}
              min={arrival || undefined}
              onChange={(e) => setDeparture(e.target.value)}
            />
          </Field>
        )}
      </div>
      <Field label="Notes" htmlFor="stop-notes">
        <textarea
          id="stop-notes"
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          rows={3}
          maxLength={2000}
          placeholder="Where you're staying, tickets, things to see…"
          className="block w-full rounded-xl border border-line bg-surface px-3.5 py-2.5 text-[15px] text-ink shadow-sm placeholder:text-ink-muted/70 focus:border-ocean-500 focus:outline-none focus:ring-4 focus:ring-ocean-100"
        />
      </Field>

      {shownError && (
        <div role="alert" className="flex gap-2.5 rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-900">
          <AlertTriangle className="mt-0.5 size-4 shrink-0" />
          {shownError}
        </div>
      )}

      <div className="flex flex-col-reverse gap-2 pt-1 sm:flex-row sm:justify-end">
        <Button type="button" variant="ghost" onClick={onCancel} disabled={pending}>
          Cancel
        </Button>
        <Button type="submit" disabled={pending}>
          {pending && <Loader2 className="size-4 animate-spin" />}
          {stop ? "Save changes" : "Add stop"}
        </Button>
      </div>
    </form>
  );
}
