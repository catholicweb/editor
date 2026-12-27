/**
 * ⚠️⚠️⚠️ CRITICAL INTER-DEPENDENCY WARNING ⚠️⚠️⚠️
 *
 * This file's API calls MUST match the endpoints defined in:
 *   - config-api/src/index.js (endpoint definitions)
 *   - web-template/docs/.vitepress/migrate.js (also uses these endpoints)
 *
 * The contract for these endpoints is canonical in config-api/README.md:
 *   - local:   ../../../../../config-api/README.md
 *   - GitHub:  https://github.com/catholicweb/config-api/blob/main/README.md
 * Endpoint definitions live in https://github.com/catholicweb/config-api/blob/main/src/index.js.
 * Before changing API calls, update ALL dependent files (config-api/src/index.js,
 * web-template/docs/.vitepress/migrate.js, and this module).
 */

// Thin client for two hosts:
//   - the parroquia-config-api worker (magic-link login, list, PUT writes)
//   - the public read host (data.parroquia.app or whatever the site owner
//     configures) that serves file bytes at /:slug/:token with NO auth,
//     since content is public. Listing (which tokens exist) still comes
//     from the worker; only the byte content is fetched from the public host.

function trimBase(base) {
  return (base || '').replace(/\/$/, '');
}

async function errText(res) {
  try {
    return await res.text();
  } catch {
    return `HTTP ${res.status}`;
  }
}

// Browsers cap the total payload of keepalive fetches (Chrome: 64 KiB) and
// reject an over-cap body with TypeError: Failed to fetch. A flush can drop
// keepalive and still complete while the page is merely hidden; on real
// unload it is best-effort — the best a body this big can do.
const KEEPALIVE_BODY_LIMIT = 56 * 1024; // bytes, margin under the 64 KiB cap
function keepaliveFor(body, wantKeepalive) {
  if (!wantKeepalive) return false;
  const bytes = new TextEncoder().encode(String(body)).length;
  if (bytes <= KEEPALIVE_BODY_LIMIT) return true;
  console.warn(`[api] body ${bytes} bytes exceeds the keepalive cap; sending without keepalive`);
  return false;
}

// ---- worker: magic-link login (no auth) -----------------------------------

export async function requestMagicLink(apiBase, email) {
  const res = await fetch(`${trimBase(apiBase)}/auth/request`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email }),
  });
  if (!res.ok) throw new Error(`No se pudo enviar el enlace: ${await errText(res)}`);
  return res.json(); // { ok, email }
}

export async function exchangeMagic(apiBase, code) {
  const res = await fetch(`${trimBase(apiBase)}/auth/magic`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ code }),
  });
  if (!res.ok) throw new Error(`No se pudo validar el enlace: ${await errText(res)}`);
  return res.json(); // { ok, slug, token, email, slugs } (multisession: email + full slug roster)
}

// Errors carry the HTTP status, so callers can tell "signed out" from "offline".
async function httpError(res, message) {
  const err = new Error(`${message}: ${await errText(res)}`);
  err.status = res.status;
  return err;
}

export async function exchangeLoginCode(apiBase, email, code) {
  const res = await fetch(`${trimBase(apiBase)}/auth/code`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, code }),
  });
  if (!res.ok) throw await httpError(res, 'Código incorrecto o caducado');
  return res.json(); // { ok, slug, token, email, slugs }
}

// { token } is a replacement for the current one, or null if none is due.
export async function refreshSession(apiBase, token) {
  const res = await fetch(`${trimBase(apiBase)}/auth/refresh`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!res.ok) throw await httpError(res, 'No se pudo renovar la sesión');
  return res.json();
}

export async function logoutSession(apiBase, token) {
  await fetch(`${trimBase(apiBase)}/auth/logout`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
  });
}

// ---- worker (auth) calls ---------------------------------------------------

// Resolve a bearer token to its identity: the token's slug, its bound email and
// the full roster of slugs that email can edit (multisession). login() uses it
// to refresh the identity on every load and as a fallback for legacy saved
// sessions that predate storing the slug alongside the token.
export async function whoami(apiBase, token) {
  const res = await fetch(`${trimBase(apiBase)}/whoami`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!res.ok) throw await httpError(res, 'No se pudo resolver el token');
  return res.json(); // { slug, email, slugs }
}

export async function listFiles(apiBase, slug) {
  const res = await fetch(`${trimBase(apiBase)}/sites/${encodeURIComponent(slug)}/list`);
  if (!res.ok) throw new Error(`No se pudo listar los ficheros: ${await errText(res)}`);
  return res.json(); // { slug, files: [url, ...] } — absolute public URLs (no tokens)
}

// ---- worker: editor roster (who can edit this slug) ------------------------
// Gated by any valid editor token for the slug (Bearer editor | admin secret).
// The contract is canonical in config-api/README.md.

export async function listEditors(apiBase, slug, token) {
  const res = await fetch(`${trimBase(apiBase)}/sites/${encodeURIComponent(slug)}/editors`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!res.ok) throw new Error(`No se pudieron listar los editores: ${await errText(res)}`);
  return res.json(); // { ok, slug, editors: [email, ...] }
}

export async function addEditor(apiBase, slug, token, email) {
  const res = await fetch(`${trimBase(apiBase)}/sites/${encodeURIComponent(slug)}/editors`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({ email }),
  });
  if (!res.ok) throw new Error(`No se pudo añadir el editor: ${await errText(res)}`);
  return res.json(); // { ok, slug, sent, email }
}

export async function removeEditor(apiBase, slug, token, email) {
  const res = await fetch(`${trimBase(apiBase)}/sites/${encodeURIComponent(slug)}/editors`, {
    method: 'DELETE',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({ email }),
  });
  if (!res.ok) throw new Error(`No se pudo eliminar el editor: ${await errText(res)}`);
  return res.json(); // { ok, slug, email }
}

// Create a brand-new site/slug, grant the given email edit access and email them
// an invite magic link. POST /sites/:slug — sends the caller's bearer token (the
// API is expected to authorize editors, not just admin, for creation).
export async function createSite(apiBase, token, slug, email) {
  const res = await fetch(`${trimBase(apiBase)}/sites/${encodeURIComponent(slug)}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({ email }),
  });
  if (!res.ok) throw new Error(`No se pudo crear el sitio: ${await errText(res)}`);
  return res.json(); // { ok, slug, sent, email }
}

export async function putFile(apiBase, slug, token, fileToken, body, contentType, { keepalive = false } = {}) {
  const res = await fetch(
    `${trimBase(apiBase)}/sites/${encodeURIComponent(slug)}/${encodeURIComponent(fileToken)}`,
    {
      method: 'PUT',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': contentType || 'application/octet-stream',
      },
      body,
      // keepalive lets the request survive page unload (used for the on-leave
      // flush). We need a real fetch (not sendBeacon) to carry the bearer token.
      // Dropped automatically when the body would exceed the browser's keepalive
      // payload cap, which would otherwise reject the request outright.
      keepalive: keepaliveFor(body, keepalive),
    }
  );
  if (!res.ok) throw await httpError(res, 'No se pudo guardar el fichero');
  return res.json(); // { ok, slug, key, url } — `url` is the absolute public URL of the file
}

// Patch `config.json` with a small diff (see lib/patch.js). The server applies
// the absolute ops onto its *current* stored document and returns the merged
// result, which the editor adopts back (so multi-editor freshness is preserved).
// Scoped to config.json — the only file the editor edits concurrently.
export async function patchFile(apiBase, slug, token, ops, { keepalive = false } = {}) {
  const body = JSON.stringify({ ops });
  const res = await fetch(
    `${trimBase(apiBase)}/sites/${encodeURIComponent(slug)}/config.json`,
    {
      method: 'PATCH',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body,
      // keepalive lets the request survive page unload (used for the on-leave
      // flush), same as putFile; patches stay small enough to fit the cap.
      // Guarded against the browser's keepalive payload cap regardless.
      keepalive: keepaliveFor(body, keepalive),
    }
  );
  if (!res.ok) throw await httpError(res, 'No se pudo guardar el fichero');
  return res.json(); // { ok, slug, key, data, skipped }
}

// ---- public data host (read) calls ----------------------------------------
// No Authorization header here on purpose: content is served publicly.
//
// Every GET to the public data host is forced to bypass the browser HTTP
// cache (Cache-Control: no-cache + a cache-busting search param).
// We must never, ever show stale content in the editor.

function nocacheUrl(url) {
  const sep = url.includes('?') ? '&' : '?';
  return `${url}${sep}_=${Date.now()}`;
}

// Resolve a value to an absolute URL. Media field values are plain absolute URLs
// now (no token decoding) — those pass through untouched. Kept as the internal
// builder for non-media reads (e.g. config.json bytes at
// data.parroquia.app/<slug>/config.json).
export function publicFileUrl(dataBase, slug, value) {
  if (/^(https?:)?\/\//.test(value || '')) return value; // absolute -> as-is
  if (value.includes('/')) return `${trimBase(dataBase)}/${encodeURIComponent(value)}`;
  return `${trimBase(dataBase)}/${slug}/${encodeURIComponent(value)}`;
}

export async function getFileText(dataBase, slug, fileToken) {
  const url = nocacheUrl(publicFileUrl(dataBase, slug, fileToken));
  const res = await fetch(url, { cache: 'no-cache' });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`No se pudo leer el fichero: ${await errText(res)}`);
  return res.text();
}

// List every existing site slug, for availability checks before creating a new
// one. Read from the public host (slugs.json is `{ "slugs": [...] }`); cache is
// bypassed the same way as file reads so availability is never stale.
export async function listAllSlugs(dataBase) {
  const url = nocacheUrl(`${trimBase(dataBase)}/slugs.json`);
  const res = await fetch(url, { cache: 'no-cache' });
  if (!res.ok) throw new Error(`No se pudieron listar los slugs: ${await errText(res)}`);
  const data = await res.json();
  return data.slugs || [];
}


// ---- worker: config.json version history (undo / restore) ------------------
// config-api keeps an immutable copy of every config.json write (PUT, PATCH,
// rollback...). The contract is canonical in config-api/README.md ("Config
// versions"). The list is editor-gated; reading one version is a plain public
// GET on its `url` (data host, no auth) — there is no GET /versions/:id.

// Newest-first history: [{ id, timestamp, size, url }, ...]
export async function listVersions(apiBase, slug, token, { limit = 200 } = {}) {
  const res = await fetch(
    `${trimBase(apiBase)}/sites/${encodeURIComponent(slug)}/versions?limit=${limit}`,
    { headers: { Authorization: `Bearer ${token}` } }
  );
  if (!res.ok) throw new Error(`No se pudo cargar el historial: ${await errText(res)}`);
  const data = await res.json();
  return data.versions || [];
}

// Versions are immutable, so the regular HTTP cache is fine here (unlike the
// living files above, which must always bypass it).
export async function fetchVersion(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`No se pudo descargar la versión: HTTP ${res.status}`);
  return JSON.parse(await res.text());
}
