// misas.org, through config-api's pass-through (misas.org sends no CORS headers).

async function get(base, path) {
  const res = await fetch(`${String(base || 'https://api.parroquia.app').replace(/\/+$/, '')}${path}`, { signal: AbortSignal.timeout(10000) });
  if (!res.ok) throw new Error(`misas.org ${res.status}`);
  return res.json();
}

/** Churches around a point, nearest first: { count, offset (of the next page), parishes }. */
export const searchParishes = (base, lat, lon, offset = 0) => get(base, `/misas/search?lat=${lat}&lon=${lon}&offset=${offset}`);

export const getParish = (base, uri) => get(base, `/misas/parish?uri=${encodeURIComponent(uri)}`);

export function meters(a, b) {
  const rad = Math.PI / 180;
  const x = (b.lon - a.lon) * rad * Math.cos(((a.lat + b.lat) / 2) * rad);
  const y = (b.lat - a.lat) * rad;
  return Math.hypot(x, y) * 6371000;
}

const GENERIC = new Set(['iglesia', 'parroquia', 'eliza', 'parrokia', 'ermita', 'capilla', 'san', 'santa', 'santo', 'nuestra', 'senora', 'del', 'las', 'los']);
const words = (s) => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length > 2 && !GENERIC.has(w));

/** The parish of a place ({ name, lat, lon }), or null when there is none or several could be it. */
export function matchParish(place, parishes) {
  const saved = place.misasId && parishes.find((p) => String(p.id) === String(place.misasId));
  if (saved) return saved;
  const near = parishes
    .map((p) => ({ p, d: meters({ lat: Number(place.lat), lon: Number(place.lon) }, { lat: Number(p.lat), lon: Number(p.long) }) }))
    .filter((x) => x.d <= 200);
  const close = near.filter((x) => x.d <= 50);
  if (close.length === 1) return close[0].p;
  const mine = words(place.name);
  const named = near.filter((x) => words(x.p.name).some((w) => mine.includes(w)));
  return named.length === 1 ? named[0].p : null;
}

/** Contact details of a parish, as a list like the site's own `social`. */
export function parishContacts(parish) {
  return ['telephone', 'email', 'web', 'facebook', 'youtube', 'instagram', 'twitter'].map((k) => String(parish?.[k] ?? '').trim()).filter(Boolean);
}

/** The Masses of the season a date falls in (periods run from month/day to month/day). */
export function seasonMasses(parish, date = new Date()) {
  const md = (p) => p.month * 100 + p.day;
  const day = (date.getMonth() + 1) * 100 + date.getDate();
  const period = (parish?.periods || []).find((p) => {
    if (!p.begin?.month || !p.end?.month) return true;
    const from = md(p.begin);
    const to = md(p.end);
    return from <= to ? day >= from && day <= to : day >= from || day <= to;
  });
  return period?.masses || [];
}
