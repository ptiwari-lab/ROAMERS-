"use client";

import Image from "next/image";
import { Check, Sparkles } from "lucide-react";
import { DESTINATIONS, PHOTOS, type PhotoKey } from "@/lib/images";
import { cn } from "@/lib/format";

/** Choose one of the bundled destination photos, or "Automatic" (from the destination). */
export function CoverPicker({
  value,
  onChange,
  autoPreview,
  name = "cover",
}: {
  value: PhotoKey | null;
  onChange: (v: PhotoKey | null) => void;
  /** The photo "Automatic" would use right now. */
  autoPreview: { src: (typeof PHOTOS)[PhotoKey]; label: string | null };
  name?: string;
}) {
  const options = [...DESTINATIONS].sort((a, b) => a.name.localeCompare(b.name));
  return (
    <fieldset>
      <legend className="sr-only">Cover photo</legend>
      <div className="grid max-h-80 grid-cols-3 gap-2.5 overflow-y-auto p-1 sm:grid-cols-4 lg:grid-cols-5">
        <Option name={name} checked={value === null} onSelect={() => onChange(null)} src={autoPreview.src} label="Automatic" sub={autoPreview.label ?? "From destination"} auto />
        {options.map((d) => (
          <Option key={d.key} name={name} checked={value === d.key} onSelect={() => onChange(d.key)} src={PHOTOS[d.key]} label={d.name} sub={d.region} />
        ))}
      </div>
    </fieldset>
  );
}

function Option({
  name,
  checked,
  onSelect,
  src,
  label,
  sub,
  auto = false,
}: {
  name: string;
  checked: boolean;
  onSelect: () => void;
  src: (typeof PHOTOS)[PhotoKey];
  label: string;
  sub: string;
  auto?: boolean;
}) {
  return (
    <label
      className={cn(
        "group relative flex aspect-[4/3] cursor-pointer overflow-hidden rounded-xl text-left shadow-card transition",
        checked ? "ring-[3px] ring-coral-500 ring-offset-2 ring-offset-surface" : "hover:-translate-y-0.5 hover:shadow-lift",
      )}
    >
      <input type="radio" name={name} className="sr-only" checked={checked} onChange={onSelect} aria-label={`${label} cover`} />
      <Image src={src} alt="" fill sizes="160px" className="object-cover" placeholder="blur" />
      <span className="absolute inset-0 bg-gradient-to-t from-navy-900/80 via-navy-900/10 to-transparent" aria-hidden />
      {checked && (
        <span className="absolute right-1.5 top-1.5 flex size-6 items-center justify-center rounded-full bg-coral-600 text-white shadow">
          <Check className="size-3.5" strokeWidth={3} />
        </span>
      )}
      {auto && (
        <span className="absolute left-1.5 top-1.5 inline-flex items-center gap-1 rounded-full bg-white/95 px-2 py-0.5 text-[10px] font-bold text-ink">
          <Sparkles className="size-3 text-sun-500" /> Auto
        </span>
      )}
      <span className="relative mt-auto w-full p-2 text-white">
        <span className="block truncate text-xs font-bold leading-tight">{label}</span>
        <span className="block truncate text-[10px] text-white/75">{sub}</span>
      </span>
    </label>
  );
}
