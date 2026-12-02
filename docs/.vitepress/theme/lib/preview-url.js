// Which site the live preview iframe loads (and posts messages to).
// Mirrors web-template's siteOrigin (docs/.vitepress/fetch.js): `dev.siteurl` from
// config.json when present, else https://{slug}.parroquia.app. Only the origin is
// used, so a trailing path/slash in the setting is harmless.

const LOCAL_HOST = /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/i;

export function previewOrigin(config, slug) {
  const fallback = `https://${slug || 'demo'}.parroquia.app`;
  const raw = typeof config?.dev?.siteurl === 'string' ? config.dev.siteurl.trim() : '';
  if (!raw) return fallback;
  try {
    const u = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(raw) ? raw : `https://${raw}`);
    if (u.protocol === 'http:' && !LOCAL_HOST.test(u.host)) u.protocol = 'https:'; // plain http only for local dev servers
    if (u.protocol !== 'https:' && u.protocol !== 'http:') return fallback;
    return u.origin;
  } catch {
    return fallback; // malformed value: never leave the preview blank
  }
}
