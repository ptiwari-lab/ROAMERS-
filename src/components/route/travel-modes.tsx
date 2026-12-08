import { Bus, CarTaxiFront, Footprints, Motorbike, Plane, Ship, TrainFront, Waypoints, type LucideIcon } from "lucide-react";
import type { TravelMode } from "@/lib/route";

export const MODE_META: Record<TravelMode, { label: string; icon: LucideIcon; line: "solid" | "dashed" | "dotted" }> = {
  car: { label: "Car / Cab", icon: CarTaxiFront, line: "solid" },
  bus: { label: "Bus", icon: Bus, line: "solid" },
  train: { label: "Train", icon: TrainFront, line: "solid" },
  flight: { label: "Flight", icon: Plane, line: "dashed" },
  bike: { label: "Bike / Two-wheeler", icon: Motorbike, line: "solid" },
  walk: { label: "Walking", icon: Footprints, line: "dotted" },
  // Legacy values the database still accepts; not offered in the picker.
  ferry: { label: "Ferry", icon: Ship, line: "dashed" },
  other: { label: "Other", icon: Waypoints, line: "solid" },
};

/** Short label for tight spaces. */
export function modeShortLabel(mode: TravelMode) {
  return mode === "bike" ? "Bike" : mode === "car" ? "Cab" : MODE_META[mode].label;
}

