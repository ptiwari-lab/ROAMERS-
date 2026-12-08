// npm run preview:local
//
// Runs the REAL app (sign-up, trips, invites, expenses… with as many accounts as you like)
// against the LOCAL TEST STAND-IN for Supabase (tests/local-supabase/server.mjs): an in-memory
// Postgres (PGlite) with all migrations and Row Level Security.
//
// - It is NOT Supabase. Data lives in memory and is erased when you stop this command.
// - It never writes .env.local and builds into .next-local/, so it cannot affect your normal
//   `npm run dev` / `npm run build`. Next.js still loads .env.local, so EVERY Supabase variable
//   is set explicitly below (explicit values win): your real URL and key are never used here.
// - Every page shows a purple "Local preview" banner.
//
// Open http://localhost:3200 · stop with Ctrl+C.
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const SB_PORT = 54321;
const APP_PORT = Number(process.env.PORT ?? 3200);
const children = [];
const stop = () => { for (const c of children) c.kill(); process.exit(0); };
process.on("SIGINT", stop);
process.on("SIGTERM", stop);

function run(cmd, args, env, { capture = false } = {}) {
  const c = spawn(cmd, args, { cwd: root, env: { ...process.env, ...env }, stdio: capture ? ["ignore", "pipe", "inherit"] : "inherit" });
  children.push(c);
  return c;
}

console.log("Starting the local test database (PGlite + all migrations)…");
const sb = run(process.execPath, ["tests/local-supabase/server.mjs", String(SB_PORT)], {}, { capture: true });
const anonKey = await new Promise((resolve, reject) => {
  let out = "";
  sb.stdout.on("data", (d) => {
    out += d;
    const m = out.match(/NEXT_PUBLIC_SUPABASE_ANON_KEY=(\S+)/);
    if (m) resolve(m[1]);
  });
  sb.on("exit", (code) => reject(new Error(`Test database exited (${code}). Is port ${SB_PORT} already in use?`)));
});

const env = {
  NEXT_PUBLIC_SUPABASE_URL: `http://localhost:${SB_PORT}`,
  NEXT_PUBLIC_SUPABASE_ANON_KEY: anonKey,
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: anonKey, // must be set too, or .env.local's real key would win
  NEXT_PUBLIC_SITE_URL: `http://localhost:${APP_PORT}`,
  NEXT_PUBLIC_TRIPSPLIT_LOCAL_PREVIEW: "1",
  TRIPSPLIT_DIST_DIR: ".next-local",
};
console.log("Building the app for local preview (about a minute)…");
const nextBin = fileURLToPath(new URL("../node_modules/next/dist/bin/next", import.meta.url));
const build = run(process.execPath, [nextBin, "build"], env);
const code = await new Promise((r) => build.on("exit", r));
if (code !== 0) { console.error("Build failed."); stop(); }
run(process.execPath, [nextBin, "start", "-p", String(APP_PORT)], env);
console.log(`\n  Local preview: http://localhost:${APP_PORT}\n  (test database in memory — not Supabase; erased when you press Ctrl+C)\n`);
