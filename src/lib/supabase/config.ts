/**
 * Supabase configuration. Values come only from environment variables (see
 * .env.example). Nothing secret is hard-coded here, and only the PUBLIC key
 * (publishable key, or the older "anon" key) is ever used. A secret or
 * service-role key is refused, never used.
 *
 * Both key names are accepted because Supabase now shows a "publishable key"
 * (sb_publishable_…) in new projects, while older projects show an "anon" key.
 * Next.js only inlines NEXT_PUBLIC_* variables when they are written out in full,
 * so each name is referenced literally below.
 */
const rawUrl = (process.env.NEXT_PUBLIC_SUPABASE_URL ?? "").trim();
const rawKey = (process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || "").trim();

const looksLikePlaceholder = (v: string) => /your-project-ref|your-anon|your-publishable|<.*>/i.test(v);

function isValidUrl(v: string) {
  try {
    const u = new URL(v);
    return u.protocol === "https:" || u.protocol === "http:";
  } catch {
    return false;
  }
}

/** True when the key is a secret/service-role key, which must never be used by this app. */
function isSecretKey(v: string) {
  if (v.startsWith("sb_secret_")) return true;
  const parts = v.split(".");
  if (parts.length !== 3) return false;
  try {
    const json = JSON.parse(atob(parts[1]!.replace(/-/g, "+").replace(/_/g, "/")));
    return json?.role === "service_role";
  } catch {
    return false;
  }
}

export type SetupIssue = "missing-url" | "invalid-url" | "missing-key" | "placeholder" | "secret-key";

/** What is wrong with the configuration (codes only — never the values themselves). */
export const setupIssues: SetupIssue[] = (() => {
  const issues: SetupIssue[] = [];
  if (!rawUrl) issues.push("missing-url");
  else if (!isValidUrl(rawUrl)) issues.push("invalid-url");
  if (!rawKey) issues.push("missing-key");
  else if (isSecretKey(rawKey)) issues.push("secret-key");
  if ((rawUrl && looksLikePlaceholder(rawUrl)) || (rawKey && looksLikePlaceholder(rawKey))) issues.push("placeholder");
  return issues;
})();

export const isSupabaseConfigured = setupIssues.length === 0;

/** Only exported when usable, so a refused (secret) key can never be passed to a client. */
export const supabaseUrl = isSupabaseConfigured ? rawUrl : "";
export const supabaseAnonKey = isSupabaseConfigured ? rawKey : "";

/**
 * True only for `npm run preview:local`, which points the app at the in-memory test
 * stand-in (tests/local-supabase). Never set this for a real deployment.
 */
export const isLocalPreview = process.env.NEXT_PUBLIC_TRIPSPLIT_LOCAL_PREVIEW === "1";
