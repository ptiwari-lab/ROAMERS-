import type { TripCategory } from "@/lib/supabase/database.types";

/** Trip categories a leader can label a trip with. Pilgrimage / religious event / heritage are
 *  descriptive labels so people can decide for themselves — never an eligibility rule. */
export const TRIP_CATEGORIES: { value: TripCategory; label: string }[] = [
  { value: "road_trip", label: "Road trip / weekend getaway" },
  { value: "adventure", label: "Camping & adventure" },
  { value: "trekking", label: "Trekking & hiking" },
  { value: "mountains", label: "Mountains & hill stations" },
  { value: "beach", label: "Beaches & islands" },
  { value: "wildlife", label: "Wildlife & nature" },
  { value: "heritage", label: "Heritage journey" },
  { value: "cultural", label: "Cultural tour" },
  { value: "pilgrimage", label: "Pilgrimage" },
  { value: "religious_event", label: "Religious event / festival" },
  { value: "food", label: "Food trail" },
  { value: "city", label: "City break" },
  { value: "other", label: "Other" },
];
export const tripCategoryLabel = (c: string | null) => TRIP_CATEGORIES.find((x) => x.value === c)?.label ?? null;

/** Travel interests (all optional, private by default). */
export const INTERESTS: { value: string; label: string; emoji: string }[] = [
  { value: "pilgrimage", label: "Pilgrimages & sacred heritage", emoji: "🛕" },
  { value: "mountains", label: "Mountains & hill stations", emoji: "🏔️" },
  { value: "beaches", label: "Beaches & islands", emoji: "🏝️" },
  { value: "trekking", label: "Trekking & hiking", emoji: "🥾" },
  { value: "camping", label: "Camping & adventure", emoji: "⛺" },
  { value: "wildlife", label: "Wildlife & nature", emoji: "🐅" },
  { value: "history", label: "Historical places & monuments", emoji: "🏛️" },
  { value: "food_culture", label: "Food & cultural experiences", emoji: "🍛" },
  { value: "road_trips", label: "Road trips & weekend getaways", emoji: "🚗" },
  { value: "spiritual", label: "Spiritual & cultural tourism", emoji: "🪷" },
];

/** Sacred and heritage destinations from many traditions — places you might like to visit,
 *  NOT a question about your own faith. */
export const SACRED_DESTINATIONS: { value: string; label: string }[] = [
  { value: "char_dham", label: "Char Dham (Uttarakhand)" },
  { value: "jyotirlingas", label: "Jyotirlinga temples" },
  { value: "south_temples", label: "Temple towns of South India" },
  { value: "varanasi", label: "Varanasi & the ghats" },
  { value: "kumbh", label: "Kumbh Mela" },
  { value: "golden_temple", label: "Golden Temple, Amritsar" },
  { value: "sufi_shrines", label: "Sufi dargahs (Ajmer, Nizamuddin)" },
  { value: "buddhist_circuit", label: "Buddhist circuit (Bodh Gaya, Sarnath)" },
  { value: "jain_tirthas", label: "Jain tirthas (Palitana, Shravanabelagola)" },
  { value: "churches_goa", label: "Churches & convents of Old Goa" },
];
