// LOCAL TEST STAND-IN FOR SUPABASE — for testing and offline review only.
//
// Serves the small part of Supabase's HTTP API that ROAMERS uses (Auth: sign up,
// password login, refresh, get user, logout; PostgREST: select with eq/order and
// one-to-many / many-to-one embeds, PATCH, RPC) on top of PGlite — real Postgres
// compiled to WebAssembly — with all migrations and their Row Level Security.
// Every request runs as the signed-in user (role "authenticated" + their user id),
// exactly like Supabase, so RLS and the database functions are what decide access.
//
// It is NOT Supabase: data lives in memory and is lost when it stops, there is no
// email, and passwords are only kept in memory. Never point a deployment at it.
//
// Usage: node tests/local-supabase/server.mjs [port]   (default 54321)
import { createServer } from "node:http";
import { createHmac, randomUUID, timingSafeEqual } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { PGlite } from "@electric-sql/pglite";

const PORT = Number(process.argv[2] ?? process.env.PORT ?? 54321);
const SECRET = "local-stand-in-not-a-real-secret";
const MIG_DIR = new URL("../../supabase/migrations", import.meta.url).pathname;

// ---- JWT (HS256) -------------------------------------------------------------
const b64 = (o) => Buffer.from(typeof o === "string" ? o : JSON.stringify(o)).toString("base64url");
export function sign(payload) {
  const head = b64({ alg: "HS256", typ: "JWT" });
  const body = b64(payload);
  return `${head}.${body}.${createHmac("sha256", SECRET).update(`${head}.${body}`).digest("base64url")}`;
}
function verify(token) {
  const [h, p, s] = String(token ?? "").split(".");
  if (!h || !p || !s) return null;
  const want = createHmac("sha256", SECRET).update(`${h}.${p}`).digest();
  const got = Buffer.from(s, "base64url");
  if (got.length !== want.length || !timingSafeEqual(got, want)) return null;
  const claims = JSON.parse(Buffer.from(p, "base64url").toString());
  return claims.exp && claims.exp < Date.now() / 1000 ? null : claims;
}
export const ANON_KEY = sign({ role: "anon", iss: "local-stand-in", iat: 1765000000, exp: 2100000000 });

// ---- Database ----------------------------------------------------------------
const db = new PGlite();
await db.exec(`
  create role anon nologin;
  create role authenticated nologin;
  create role service_role nologin bypassrls;
  create schema auth;
  create table auth.users (id uuid primary key, email text, raw_user_meta_data jsonb default '{}');
  create function auth.uid() returns uuid language sql stable as
    $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
  grant usage on schema auth to anon, authenticated;
  grant execute on function auth.uid() to anon, authenticated;
  grant usage on schema public to anon, authenticated, service_role;
  alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
  alter default privileges in schema public grant all on functions to anon, authenticated, service_role;
`);
for (const f of readdirSync(MIG_DIR).filter((f) => f.endsWith(".sql")).sort()) await db.exec(readFileSync(join(MIG_DIR, f), "utf8"));

const ident = (s) => {
  if (!/^[a-z_][a-z0-9_]*$/.test(s)) throw httpError(400, "PGRST100", `Invalid identifier: ${s}`);
  return `"${s}"`;
};
const fks = (await db.query(`
  select c.conrelid::regclass::text as child, c.confrelid::regclass::text as parent,
         array(select a.attname from unnest(c.conkey) with ordinality k(n, i) join pg_attribute a on a.attrelid = c.conrelid and a.attnum = k.n order by k.i) as child_cols,
         array(select a.attname from unnest(c.confkey) with ordinality k(n, i) join pg_attribute a on a.attrelid = c.confrelid and a.attnum = k.n order by k.i) as parent_cols
  from pg_constraint c where c.contype = 'f' and c.connamespace = 'public'::regnamespace`)).rows.map((r) => ({
  ...r, child: r.child.replace(/^public\./, ""), parent: r.parent.replace(/^public\./, ""),
}));
const functions = new Map(
  (await db.query(`
    select p.proname, p.proretset, format_type(p.prorettype, null) as rettype, coalesce(p.proargnames, '{}') as argnames,
           array(select format_type(t, null) from unnest(p.proargtypes) t) as argtypes
    from pg_proc p where p.pronamespace = 'public'::regnamespace`)).rows.map((r) => [r.proname, r]),
);

let queue = Promise.resolve();
/** Runs fn with the request's role and user id; requests are serialised (one PGlite connection). */
function asUser(claims, fn) {
  const job = queue.then(async () => {
    const uid = claims?.role === "authenticated" ? claims.sub : "";
    await db.query("select set_config('request.jwt.claim.sub', $1, false)", [uid]);
    await db.exec(uid ? "set role authenticated" : "set role anon");
    try {
      await db.exec("begin");
      const out = await fn();
      await db.exec("commit");
      return out;
    } catch (e) {
      await db.exec("rollback").catch(() => {});
      throw e;
    } finally {
      await db.exec("reset role");
    }
  });
  queue = job.catch(() => {});
  return job;
}

// ---- PostgREST subset -------------------------------------------------------
function httpError(status, code, message) {
  return Object.assign(new Error(message), { status, pgrst: { code, message, details: null, hint: null } });
}

/** Splits "a, b(c, d(e)), f" at top-level commas. */
function splitTop(s) {
  const out = [];
  let depth = 0, cur = "";
  for (const ch of s) {
    if (ch === "(") depth++;
    if (ch === ")") depth--;
    if (ch === "," && depth === 0) { out.push(cur.trim()); cur = ""; } else cur += ch;
  }
  if (cur.trim()) out.push(cur.trim());
  return out;
}

let aliasN = 0;
/** SQL select-list for `select` on `table` aliased `alias`, with embedded relations as correlated JSON subqueries. */
function selectList(table, alias, select) {
  return splitTop(select || "*").map((item) => {
    const m = item.match(/^([a-z_]+)\((.*)\)$/s);
    if (!m) return item === "*" ? `${alias}.*` : `${alias}.${ident(item)}`;
    const [, other, inner] = m;
    const a2 = `t${++aliasN}`;
    const toParent = fks.find((f) => f.child === table && f.parent === other);
    const toChild = fks.find((f) => f.parent === table && f.child === other);
    if (toParent) {
      const on = toParent.child_cols.map((c, i) => `${a2}.${ident(toParent.parent_cols[i])} = ${alias}.${ident(c)}`).join(" and ");
      return `(select row_to_json(e) from (select ${selectList(other, a2, inner)} from public.${ident(other)} ${a2} where ${on}) e) as ${ident(other)}`;
    }
    if (toChild) {
      const on = toChild.child_cols.map((c, i) => `${a2}.${ident(c)} = ${alias}.${ident(toChild.parent_cols[i])}`).join(" and ");
      return `(select coalesce(json_agg(e), '[]'::json) from (select ${selectList(other, a2, inner)} from public.${ident(other)} ${a2} where ${on}) e) as ${ident(other)}`;
    }
    throw httpError(400, "PGRST200", `Could not find a relationship between '${table}' and '${other}'`);
  }).join(", ");
}

function whereClause(params, alias, values) {
  const conds = [];
  for (const [k, v] of params) {
    if (["select", "order", "limit", "offset", "columns"].includes(k)) continue;
    const m = v.match(/^(eq|neq|is)\.(.*)$/s);
    if (!m) throw httpError(400, "PGRST100", `Unsupported filter ${k}=${v}`);
    if (m[1] === "is") { conds.push(`${alias}.${ident(k)} is ${m[2] === "null" ? "null" : m[2] === "true" ? "true" : "false"}`); continue; }
    values.push(m[2]);
    conds.push(`${alias}.${ident(k)} ${m[1] === "eq" ? "=" : "<>"} $${values.length}`);
  }
  return conds.length ? `where ${conds.join(" and ")}` : "";
}

function limitClause(limit) {
  if (limit == null) return "";
  const n = Number(limit);
  if (!Number.isInteger(n) || n < 0) throw httpError(400, "PGRST100", "Bad limit");
  return `limit ${n}`;
}

function orderClause(order, alias) {
  if (!order) return "";
  return "order by " + order.split(",").map((part) => {
    const [col, dir = "asc", nulls] = part.split(".");
    return `${alias}.${ident(col)} ${dir === "desc" ? "desc" : "asc"}${nulls === "nullsfirst" ? " nulls first" : nulls === "nullslast" ? " nulls last" : ""}`;
  }).join(", ");
}

async function restTable(method, table, params, body, claims) {
  ident(table);
  aliasN = 0;
  const values = [];
  if (method === "GET") {
    const sql = `select coalesce(json_agg(r), '[]'::json) as j from (select ${selectList(table, "t0", params.get("select"))} from public.${ident(table)} t0 ${whereClause(params, "t0", values)} ${orderClause(params.get("order"), "t0")} ${limitClause(params.get("limit"))}) r`;
    return (await asUser(claims, () => db.query(sql, values))).rows[0].j;
  }
  if (method === "PATCH") {
    const sets = Object.entries(body ?? {}).map(([k, v]) => { values.push(v); return `${ident(k)} = $${values.length}`; });
    if (!sets.length) throw httpError(400, "PGRST100", "Empty update");
    const where = whereClause(params, `public.${ident(table)}`, values);
    const sql = `with u as (update public.${ident(table)} set ${sets.join(", ")} ${where} returning *) select coalesce(json_agg(r), '[]'::json) as j from (select ${selectList(table, "t0", params.get("select"))} from u t0) r`;
    return (await asUser(claims, () => db.query(sql, values))).rows[0].j;
  }
  throw httpError(405, "PGRST105", `${method} is not supported by the local stand-in`);
}

async function rpc(name, args, claims) {
  const fn = functions.get(name);
  if (!fn || name.startsWith("_")) throw httpError(404, "PGRST202", `Could not find the function public.${name}`);
  const values = [];
  const named = Object.entries(args ?? {}).map(([k, v]) => {
    const i = fn.argnames.indexOf(k);
    if (i < 0) throw httpError(404, "PGRST202", `Function ${name} has no parameter ${k}`);
    const type = fn.argtypes[i];
    values.push(type.startsWith("json") && v !== null ? JSON.stringify(v) : v);
    return `${ident(k)} => $${values.length}::${type}`;
  });
  const call = `public.${ident(name)}(${named.join(", ")})`;
  const sql = fn.proretset
    ? `select coalesce(json_agg(r), '[]'::json) as j from ${call} r`
    : `select to_json(${call}) as j`;
  const j = (await asUser(claims, () => db.query(sql, values))).rows[0].j;
  return fn.rettype === "void" ? undefined : j;
}

// ---- Auth (GoTrue subset) ------------------------------------------------------
const users = new Map(); // email -> { id, password, meta, createdAt }
const refreshTokens = new Map(); // token -> email
const userJson = (u, email) => ({
  id: u.id, aud: "authenticated", role: "authenticated", email, email_confirmed_at: u.createdAt, phone: "",
  confirmed_at: u.createdAt, last_sign_in_at: new Date().toISOString(), app_metadata: { provider: "email", providers: ["email"] },
  user_metadata: u.meta, identities: [], created_at: u.createdAt, updated_at: u.createdAt, is_anonymous: false,
});
function session(email) {
  const u = users.get(email);
  const now = Math.floor(Date.now() / 1000);
  const refresh = randomUUID();
  refreshTokens.set(refresh, email);
  return {
    access_token: sign({ sub: u.id, email, role: "authenticated", aud: "authenticated", iat: now, exp: now + 3600, session_id: randomUUID() }),
    token_type: "bearer", expires_in: 3600, expires_at: now + 3600, refresh_token: refresh, user: userJson(u, email),
  };
}
const authError = (status, code, msg) => Object.assign(new Error(msg), { status, auth: { code: status, error_code: code, msg } });

async function auth(method, path, query, body, bearer) {
  if (method === "POST" && path === "/signup") {
    const email = String(body?.email ?? "").trim().toLowerCase();
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw authError(400, "validation_failed", "Unable to validate email address: invalid format");
    if (String(body?.password ?? "").length < 6) throw authError(422, "weak_password", "Password should be at least 6 characters.");
    if (users.has(email)) throw authError(422, "user_already_exists", "User already registered");
    const u = { id: randomUUID(), password: body.password, meta: body.data ?? {}, createdAt: new Date().toISOString() };
    users.set(email, u);
    await asUser(null, async () => {
      await db.exec("reset role");
      await db.query("insert into auth.users (id, email, raw_user_meta_data) values ($1, $2, $3)", [u.id, email, JSON.stringify(u.meta)]);
    });
    return session(email);
  }
  if (method === "POST" && path === "/token") {
    if (query.get("grant_type") === "password") {
      const email = String(body?.email ?? "").trim().toLowerCase();
      if (users.get(email)?.password !== body?.password) throw authError(400, "invalid_credentials", "Invalid login credentials");
      return session(email);
    }
    if (query.get("grant_type") === "refresh_token") {
      const email = refreshTokens.get(body?.refresh_token);
      if (!email) throw authError(400, "refresh_token_not_found", "Invalid Refresh Token: Refresh Token Not Found");
      refreshTokens.delete(body.refresh_token);
      return session(email);
    }
  }
  if (method === "GET" && path === "/user") {
    const claims = verify(bearer);
    const entry = claims?.role === "authenticated" && [...users.entries()].find(([, u]) => u.id === claims.sub);
    if (!entry) throw authError(401, "bad_jwt", "invalid JWT: unable to parse or verify signature");
    return userJson(entry[1], entry[0]);
  }
  if (method === "POST" && path === "/logout") return undefined;
  throw authError(404, "not_found", `Not supported by the local stand-in: ${method} ${path}`);
}

// ---- HTTP ------------------------------------------------------------------------
const server = createServer(async (req, res) => {
  const cors = {
    "access-control-allow-origin": req.headers.origin ?? "*",
    "access-control-allow-headers": req.headers["access-control-request-headers"] ?? "*",
    "access-control-allow-methods": "GET,POST,PATCH,OPTIONS",
    "access-control-allow-credentials": "true",
  };
  if (req.method === "OPTIONS") { res.writeHead(204, cors); return res.end(); }
  const url = new URL(req.url, "http://x");
  let raw = "";
  for await (const chunk of req) raw += chunk;
  const body = raw ? JSON.parse(raw) : undefined;
  const bearer = (req.headers.authorization ?? "").replace(/^Bearer /i, "");
  const send = (status, data) => {
    if (data === undefined) { res.writeHead(status === 200 ? 204 : status, cors); return res.end(); }
    res.writeHead(status, { ...cors, "content-type": "application/json" });
    res.end(JSON.stringify(data));
  };
  try {
    // TEST-ONLY helper (exists only in this local stand-in): pretend everyone currently on a trip
    // joined N days earlier, so late-joiner rules can be exercised in a same-day browser test.
    if (req.method === "POST" && url.pathname === "/__test__/backdate-members") {
      const days = Math.max(0, Math.min(30, Number(body?.days ?? 0)));
      await asUser(null, async () => {
        await db.exec("reset role");
        await db.query("update public.trip_members set joined_at = joined_at - make_interval(days => $2::int) where trip_id = $1", [body?.trip_id, days]);
      });
      return send(200, { ok: true });
    }
    if (verify(req.headers.apikey) === null) throw httpError(401, "PGRST301", "Invalid API key");
    if (url.pathname.startsWith("/auth/v1")) return send(200, await auth(req.method, url.pathname.slice(8), url.searchParams, body, bearer));
    const claims = verify(bearer);
    if (bearer && !claims) throw httpError(401, "PGRST301", "JWT expired");
    const m = url.pathname.match(/^\/rest\/v1\/(rpc\/)?([a-z_]+)$/);
    if (!m) throw httpError(404, "PGRST125", `Unknown path ${url.pathname}`);
    return send(200, m[1] ? await rpc(m[2], body, claims) : await restTable(req.method, m[2], url.searchParams, body, claims));
  } catch (e) {
    if (e.auth) return send(e.status, e.auth);
    if (e.pgrst) return send(e.status, e.pgrst);
    // Postgres error → PostgREST shape
    const status = e.code === "42501" ? 403 : e.code === "P0002" ? 404 : 400;
    if (!e.code) console.error(e);
    return send(status, { code: e.code ?? "XX000", message: e.message, details: e.detail ?? null, hint: e.hint ?? null });
  }
});
server.listen(PORT, () => {
  console.log(`Local Supabase stand-in (PGlite + all migrations) on http://localhost:${PORT}`);
  console.log(`NEXT_PUBLIC_SUPABASE_URL=http://localhost:${PORT}`);
  console.log(`NEXT_PUBLIC_SUPABASE_ANON_KEY=${ANON_KEY}`);
});
