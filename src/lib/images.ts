import type { StaticImageData } from "next/image";
import agraImg from "../../public/images/agra.webp";
import amritsarImg from "../../public/images/amritsar.webp";
import andamanImg from "../../public/images/andaman.webp";
import authImg from "../../public/images/auth.webp";
import campingImg from "../../public/images/camping.webp";
import coorgImg from "../../public/images/coorg.webp";
import darjeelingImg from "../../public/images/darjeeling.webp";
import delhiImg from "../../public/images/delhi.webp";
import dhankarImg from "../../public/images/dhankar.webp";
import foodImg from "../../public/images/food.webp";
import goaImg from "../../public/images/goa.webp";
import hampiImg from "../../public/images/hampi.webp";
import heroImg from "../../public/images/hero.webp";
import jaipurImg from "../../public/images/jaipur.webp";
import jaisalmerImg from "../../public/images/jaisalmer.webp";
import kedarnathImg from "../../public/images/kedarnath.webp";
import keralaImg from "../../public/images/kerala.webp";
import ladakhImg from "../../public/images/ladakh.webp";
import manaliImg from "../../public/images/manali.webp";
import mumbaiImg from "../../public/images/mumbai.webp";
import munnarImg from "../../public/images/munnar.webp";
import oldgoaImg from "../../public/images/oldgoa.webp";
import rishikeshImg from "../../public/images/rishikesh.webp";
import roadtripImg from "../../public/images/roadtrip.webp";
import spitiImg from "../../public/images/spiti.webp";
import trekkingImg from "../../public/images/trekking.webp";
import udaipurImg from "../../public/images/udaipur.webp";
import varanasiImg from "../../public/images/varanasi.webp";
import wildlifeImg from "../../public/images/wildlife.webp";
import kashmirImg from "../../public/images/kashmir.webp";
import meghalayaImg from "../../public/images/meghalaya.webp";
import mysoreImg from "../../public/images/mysore.webp";
import ootyImg from "../../public/images/ooty.webp";
import sikkimImg from "../../public/images/sikkim.webp";
import pushkarImg from "../../public/images/pushkar.webp";
import gokarnaImg from "../../public/images/gokarna.webp";
import auliImg from "../../public/images/auli.webp";
import khajurahoImg from "../../public/images/khajuraho.webp";
import tawangImg from "../../public/images/tawang.webp";
import trailImg from "../../public/images/trail.webp";
import jodhpurImg from "../../public/images/jodhpur.webp";
import kutchImg from "../../public/images/kutch.webp";

// All photos are stored locally in public/images (openly licensed, from Wikimedia Commons;
// authors and licences in public/images/credits.json and on /credits). Static imports give
// Next.js the size and a blur placeholder, so nothing depends on a remote host.

export const PHOTOS = {
  kashmir: kashmirImg,
  meghalaya: meghalayaImg,
  mysore: mysoreImg,
  ooty: ootyImg,
  sikkim: sikkimImg,
  pushkar: pushkarImg,
  gokarna: gokarnaImg,
  auli: auliImg,
  khajuraho: khajurahoImg,
  tawang: tawangImg,
  trail: trailImg,
  jodhpur: jodhpurImg,
  kutch: kutchImg,
  agra: agraImg,
  amritsar: amritsarImg,
  andaman: andamanImg,
  auth: authImg,
  camping: campingImg,
  coorg: coorgImg,
  darjeeling: darjeelingImg,
  delhi: delhiImg,
  dhankar: dhankarImg,
  food: foodImg,
  goa: goaImg,
  hampi: hampiImg,
  hero: heroImg,
  jaipur: jaipurImg,
  jaisalmer: jaisalmerImg,
  kedarnath: kedarnathImg,
  kerala: keralaImg,
  ladakh: ladakhImg,
  manali: manaliImg,
  mumbai: mumbaiImg,
  munnar: munnarImg,
  oldgoa: oldgoaImg,
  rishikesh: rishikeshImg,
  roadtrip: roadtripImg,
  spiti: spitiImg,
  trekking: trekkingImg,
  udaipur: udaipurImg,
  varanasi: varanasiImg,
  wildlife: wildlifeImg,
} satisfies Record<string, StaticImageData>;
export type PhotoKey = keyof typeof PHOTOS;

export interface Destination {
  key: PhotoKey;
  name: string;
  region: string;
  tagline: string;
  /** Lower-case words that identify the place in a trip's destination/name/stops. */
  match: string[];
  /** Explore category used when you click it. */
  vibe: string;
}

export const DESTINATIONS: Destination[] = [
  { key: "ladakh", name: "Ladakh", region: "Himalaya", tagline: "High passes and turquoise lakes", match: ["ladakh", "leh", "pangong", "nubra"], vibe: "mountains" },
  { key: "goa", name: "Goa", region: "West coast", tagline: "Palm-lined beaches and sunsets", match: ["goa", "palolem", "panaji", "anjuna", "calangute"], vibe: "beach" },
  { key: "jaipur", name: "Jaipur", region: "Rajasthan", tagline: "Pink City palaces and bazaars", match: ["jaipur", "amer"], vibe: "heritage" },
  { key: "kerala", name: "Kerala backwaters", region: "South India", tagline: "Houseboats through palm canals", match: ["kerala", "alleppey", "alappuzha", "kumarakom", "kochi", "cochin"], vibe: "cultural" },
  { key: "manali", name: "Manali", region: "Himachal", tagline: "Pine valleys and snow peaks", match: ["manali", "solang", "kullu", "rohtang"], vibe: "mountains" },
  { key: "varanasi", name: "Varanasi", region: "Uttar Pradesh", tagline: "Sunrise on the ancient ghats", match: ["varanasi", "banaras", "kashi"], vibe: "pilgrimage" },
  { key: "udaipur", name: "Udaipur", region: "Rajasthan", tagline: "The city of lakes", match: ["udaipur"], vibe: "heritage" },
  { key: "rishikesh", name: "Rishikesh", region: "Uttarakhand", tagline: "Rafting, yoga and the Ganges", match: ["rishikesh", "haridwar"], vibe: "adventure" },
  { key: "hampi", name: "Hampi", region: "Karnataka", tagline: "Boulders and temple ruins", match: ["hampi"], vibe: "heritage" },
  { key: "munnar", name: "Munnar", region: "Kerala", tagline: "Rolling tea gardens", match: ["munnar"], vibe: "mountains" },
  { key: "andaman", name: "Andaman Islands", region: "Bay of Bengal", tagline: "White sand and clear water", match: ["andaman", "havelock", "port blair", "neil island", "swaraj dweep"], vibe: "beach" },
  { key: "amritsar", name: "Amritsar", region: "Punjab", tagline: "The Golden Temple at dawn", match: ["amritsar"], vibe: "pilgrimage" },
  { key: "spiti", name: "Spiti Valley", region: "Himachal", tagline: "Monasteries in a cold desert", match: ["spiti", "kaza", "key monastery"], vibe: "adventure" },
  { key: "kedarnath", name: "Kedarnath", region: "Uttarakhand", tagline: "A Himalayan pilgrimage trek", match: ["kedarnath", "char dham", "badrinath"], vibe: "pilgrimage" },
  { key: "jaisalmer", name: "Jaisalmer", region: "Rajasthan", tagline: "Golden dunes under desert skies", match: ["jaisalmer", "thar", "sam dunes"], vibe: "road_trip" },
  { key: "darjeeling", name: "Darjeeling", region: "West Bengal", tagline: "Tea slopes and toy trains", match: ["darjeeling"], vibe: "mountains" },
  { key: "coorg", name: "Coorg", region: "Karnataka", tagline: "Misty coffee country", match: ["coorg", "kodagu", "madikeri"], vibe: "mountains" },
  { key: "kashmir", name: "Kashmir", region: "Srinagar", tagline: "Shikaras on Dal Lake", match: ["kashmir", "srinagar", "dal lake", "gulmarg", "pahalgam"], vibe: "mountains" },
  { key: "meghalaya", name: "Meghalaya", region: "North-east", tagline: "Living root bridges and rain forests", match: ["meghalaya", "shillong", "cherrapunji", "sohra", "nongriat"], vibe: "adventure" },
  { key: "pushkar", name: "Pushkar", region: "Rajasthan", tagline: "A sacred lake ringed by ghats", match: ["pushkar"], vibe: "pilgrimage" },
  { key: "jodhpur", name: "Jodhpur", region: "Rajasthan", tagline: "The Blue City and Mehrangarh Fort", match: ["jodhpur", "mehrangarh"], vibe: "heritage" },
  { key: "gokarna", name: "Gokarna", region: "Karnataka coast", tagline: "Coves, cliffs and quiet beaches", match: ["gokarna"], vibe: "beach" },
  { key: "ooty", name: "Ooty", region: "Nilgiris", tagline: "Tea estates in the blue hills", match: ["ooty", "udhagamandalam", "nilgiri", "coonoor"], vibe: "mountains" },
  { key: "sikkim", name: "Sikkim", region: "Eastern Himalaya", tagline: "Gangtok and monastery country", match: ["sikkim", "gangtok", "pelling", "lachung"], vibe: "mountains" },
  { key: "tawang", name: "Tawang", region: "Arunachal Pradesh", tagline: "A monastery among high peaks", match: ["tawang"], vibe: "pilgrimage" },
  { key: "mysore", name: "Mysuru", region: "Karnataka", tagline: "Palaces and Dasara lights", match: ["mysore", "mysuru"], vibe: "heritage" },
  { key: "khajuraho", name: "Khajuraho", region: "Madhya Pradesh", tagline: "Thousand-year-old temples", match: ["khajuraho"], vibe: "heritage" },
  { key: "kutch", name: "Rann of Kutch", region: "Gujarat", tagline: "A white salt desert to the horizon", match: ["kutch", "rann", "bhuj", "dhordo"], vibe: "road_trip" },
  { key: "auli", name: "Kuari Pass", region: "Uttarakhand", tagline: "A classic Himalayan trek", match: ["kuari", "kuari pass"], vibe: "trekking" },
  { key: "wildlife", name: "Ranthambore", region: "Rajasthan", tagline: "Tiger country safaris", match: ["ranthambore", "sawai madhopur"], vibe: "wildlife" },
  { key: "agra", name: "Agra", region: "Uttar Pradesh", tagline: "The Taj Mahal", match: ["agra", "taj mahal"], vibe: "heritage" },
  { key: "mumbai", name: "Mumbai", region: "Maharashtra", tagline: "The city by the sea", match: ["mumbai", "bombay"], vibe: "city" },
  { key: "delhi", name: "Delhi", region: "National Capital", tagline: "Monuments, markets and food", match: ["delhi"], vibe: "city" },
  { key: "oldgoa", name: "Old Goa", region: "Goa", tagline: "Baroque churches and convents", match: ["old goa", "bom jesus"], vibe: "heritage" },
];

/** Photos for trip categories (Explore) and travel interests. */
export const CATEGORY_PHOTOS: Record<string, PhotoKey> = {
  road_trip: "roadtrip", adventure: "camping", trekking: "trekking", mountains: "manali", beach: "andaman", wildlife: "wildlife",
  heritage: "hampi", cultural: "udaipur", pilgrimage: "varanasi", religious_event: "amritsar", food: "food", city: "mumbai", other: "hero",
  // travel interests
  beaches: "goa", camping: "camping", history: "agra", food_culture: "food", road_trips: "roadtrip", spiritual: "rishikesh",
};

/** Generic scenery (no landmark) for places we don't have a photo of, so nothing pretends to be somewhere it isn't. */
const GENERIC: PhotoKey[] = ["roadtrip", "camping", "trekking", "trail"];

function hash(s: string) {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
  return h;
}

/** Find a destination photo from free text (destination first, then trip name, then stops). */
export function destinationFor(...texts: (string | null | undefined)[]): Destination | null {
  for (const t of texts) {
    const low = (t ?? "").toLowerCase();
    if (!low) continue;
    // Longer, more specific matches first ("old goa" before "goa").
    const hit = [...DESTINATIONS]
      .flatMap((d) => d.match.map((m) => ({ d, m })))
      .sort((a, b) => b.m.length - a.m.length)
      .find(({ m }) => low.includes(m));
    if (hit) return hit.d;
  }
  return null;
}

/** A cover photo for a trip: the real destination if we have it, otherwise a category or generic scene. */
export function isPhotoKey(k: unknown): k is PhotoKey {
  return typeof k === "string" && Object.prototype.hasOwnProperty.call(PHOTOS, k);
}

export function coverFor(opts: {
  destination?: string | null;
  name?: string | null;
  stops?: string[];
  category?: string | null;
  seed: string;
  /** A cover the trip admin picked (migration 8). Wins when it's a known photo. */
  chosen?: string | null;
}): {
  src: StaticImageData;
  /** True when the photo shows the actual place. */
  exact: boolean;
  label: string | null;
} {
  if (isPhotoKey(opts.chosen)) {
    const place = DESTINATIONS.find((x) => x.key === opts.chosen);
    return { src: PHOTOS[opts.chosen], exact: !!place, label: place?.name ?? null };
  }
  const d = destinationFor(opts.destination, opts.name, ...(opts.stops ?? []));
  if (d) return { src: PHOTOS[d.key], exact: true, label: d.name };
  if (opts.category && CATEGORY_PHOTOS[opts.category]) return { src: PHOTOS[CATEGORY_PHOTOS[opts.category]], exact: false, label: null };
  return { src: PHOTOS[GENERIC[hash(opts.seed) % GENERIC.length]!], exact: false, label: null };
}
