import type { Member } from "./types";

const AVATAR_CLASSES = [
  "bg-brand-100 text-brand-800",
  "bg-amber-100 text-amber-800",
  "bg-indigo-100 text-indigo-800",
  "bg-rose-100 text-rose-800",
  "bg-sky-100 text-sky-800",
  "bg-lime-100 text-lime-800",
  "bg-fuchsia-100 text-fuchsia-800",
  "bg-orange-100 text-orange-800",
];

/** Stable avatar colour per user id. */
export function avatarClassFor(id: string) {
  let h = 0;
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) >>> 0;
  return AVATAR_CLASSES[h % AVATAR_CLASSES.length]!;
}

export function displayName(profile: { full_name: string | null; email: string | null } | null | undefined) {
  return profile?.full_name?.trim() || profile?.email?.split("@")[0] || "Traveller";
}

export function toAvatarMember(id: string, name: string, role: Member["role"] = "member"): Member {
  return { id, name, role, avatarClass: avatarClassFor(id) };
}
