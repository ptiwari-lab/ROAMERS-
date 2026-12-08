"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { CheckCircle2, Loader2, ShieldCheck } from "lucide-react";
import { INTERESTS, SACRED_DESTINATIONS } from "@/lib/group/options";
import { saveTravelPreferences } from "@/lib/actions/group";
import { cn } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { Photo } from "@/components/media/photo";
import { CATEGORY_PHOTOS, PHOTOS } from "@/lib/images";

export function InterestsForm({ initial, initialSacred, onboarding = false }: { initial: string[]; initialSacred: string[]; onboarding?: boolean }) {
  const router = useRouter();
  const [picked, setPicked] = useState<string[]>(initial);
  const [sacred, setSacred] = useState<string[]>(initialSacred);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();
  const toggle = (list: string[], set: (v: string[]) => void, v: string) => {
    set(list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);
    setMsg(null);
  };
  const save = (skip: boolean) =>
    start(async () => {
      const res = await saveTravelPreferences(skip ? [] : picked, skip ? [] : sacred, skip);
      if (!res.ok) return setMsg({ ok: false, text: res.error });
      if (onboarding) router.push("/dashboard");
      else setMsg({ ok: true, text: "Saved." });
    });

  return (
    <div className="space-y-6">
      <p className="flex gap-2 rounded-xl bg-brand-50/60 p-3 text-sm text-brand-900">
        <ShieldCheck className="mt-0.5 size-4 shrink-0" />
        Optional and private. Only you can see these. They aren&apos;t shown to trip-mates, leaders or on Explore, and you can change or clear them any time.
      </p>
      <fieldset>
        <legend className="text-sm font-semibold text-ink">What kinds of trips do you enjoy?</legend>
        <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3">
          {INTERESTS.map((i) => {
            const on = picked.includes(i.value);
            const key = CATEGORY_PHOTOS[i.value];
            return (
              <label
                key={i.value}
                className={cn(
                  "group relative flex aspect-[4/3] cursor-pointer overflow-hidden rounded-2xl text-sm shadow-card transition",
                  on ? "ring-4 ring-coral-500 ring-offset-2 ring-offset-surface" : "hover:-translate-y-0.5 hover:shadow-lift",
                )}
              >
                {key && <Photo src={PHOTOS[key]} alt="" sizes="(min-width: 640px) 200px, 45vw" overlay="bottom" zoom />}
                <input
                  type="checkbox"
                  className="absolute right-2.5 top-2.5 size-5 accent-coral-600"
                  checked={on}
                  onChange={() => toggle(picked, setPicked, i.value)}
                />
                <span className="relative mt-auto p-3 font-bold leading-tight text-white">{i.label}</span>
              </label>
            );
          })}
        </div>
      </fieldset>
      {picked.includes("pilgrimage") && (
        <fieldset>
          <legend className="text-sm font-semibold text-ink">Sacred and heritage places you&apos;d like to visit</legend>
          <p className="mt-0.5 text-xs text-ink-muted">Destinations from many traditions, chosen as places to visit. We never ask about, store or assume your religion.</p>
          <div className="mt-2 flex flex-wrap gap-2">
            {SACRED_DESTINATIONS.map((d) => {
              const on = sacred.includes(d.value);
              return (
                <label key={d.value} className={cn("cursor-pointer rounded-full border px-3 py-1.5 text-sm", on ? "border-coral-500 bg-coral-50 font-semibold text-coral-800" : "border-line hover:border-line-strong")}>
                  <input type="checkbox" className="sr-only" checked={on} onChange={() => toggle(sacred, setSacred, d.value)} />
                  {on && <CheckCircle2 className="mr-1 inline size-3.5 text-coral-600" />}
                  {d.label}
                </label>
              );
            })}
          </div>
        </fieldset>
      )}
      <div className="flex flex-wrap items-center gap-3">
        <Button onClick={() => save(false)} disabled={pending}>
          {pending && <Loader2 className="size-4 animate-spin" />} {onboarding ? "Save and continue" : "Save interests"}
        </Button>
        {onboarding && (
          <Button variant="ghost" onClick={() => save(true)} disabled={pending}>
            Skip for now
          </Button>
        )}
        {msg && (
          <p role={msg.ok ? "status" : "alert"} className={cn("text-sm font-medium", msg.ok ? "text-brand-700" : "text-rose-700")}>
            {msg.text}
          </p>
        )}
      </div>
      <p className="text-xs text-ink-muted">Used only to suggest destinations on your dashboard. Never shared with anyone.</p>
    </div>
  );
}
