// Reading the misas.org or Google Maps link a person pastes when the list does not have their church.

const urlIn = (text) => {
  const s = String(text ?? '').trim();
  // Sharing from a phone often pastes the name before the link.
  const found = s.match(/https?:\/\/\S+/i)?.[0] || (/^[\w-]+(\.[\w-]+)+\//.test(s) ? `https://${s}` : '');
  try { return found ? new URL(found) : null; } catch { return null; }
};
const decode = (s) => { try { return decodeURIComponent(s); } catch { return s; } };

/** The misas.org uri in a link (or a bare uri), or ''. */
export function parseMisasLink(text) {
  const bare = String(text ?? '').trim();
  if (/^[a-z0-9]+(-[a-z0-9]+)+$/.test(bare)) return bare;
  const url = urlIn(bare);
  if (!url || !/^(www\.)?misas\.org$/i.test(url.hostname)) return '';
  const uri = url.pathname.replace(/\/+$/, '').split('/').pop().toLowerCase();
  return /^[a-z0-9-]{1,200}$/.test(uri) && uri !== 'p' ? uri : '';
}

const at = (lat, lon) => (Math.abs(lat) <= 90 && Math.abs(lon) <= 180 ? { lat: Number(lat), lon: Number(lon) } : null);
const PAIR = /^\s*(-?\d+\.\d+)\s*,\s*(-?\d+\.\d+)\s*$/;

/** { id } | { short: url } | { name, at } from a Google Maps link or place id, or null. */
export function parseMapsLink(text) {
  const bare = String(text ?? '').trim();
  if (/^ChIJ[\w-]{10,}$/.test(bare)) return { id: bare };
  const url = urlIn(bare);
  if (!url) return null;
  const host = url.hostname.toLowerCase();
  if (host === 'maps.app.goo.gl' || (host === 'goo.gl' && url.pathname.startsWith('/maps/'))) return { short: url.href };
  if (!/^(www\.|maps\.)?google\.(com?\.)?[a-z]{2,3}$/.test(host)) return null;

  const all = decode(url.href);
  const q = url.searchParams.get('query') || url.searchParams.get('q') || '';
  const id = url.searchParams.get('query_place_id') || q.match(/^place_id:([\w-]+)/)?.[1] || all.match(/!19s(ChIJ[\w-]+)/)?.[1];
  if (id) return { id };

  const slug = url.pathname.match(/\/maps\/(?:place|search)\/([^/@]+)/)?.[1];
  const named = slug ? decode(slug.replace(/\+/g, ' ')) : q;
  const name = PAIR.test(named) || /^\d+°/.test(named) ? '' : named.trim();
  // !3d!4d is the pin itself; @lat,lon is only where the map was looking.
  const pin = all.match(/!3d(-?\d+\.\d+)!4d(-?\d+\.\d+)/) || all.match(/@(-?\d+\.\d+),(-?\d+\.\d+)/) || q.match(PAIR) || named.match(PAIR);
  const point = pin ? at(pin[1], pin[2]) : null;
  return name || point ? { name, at: point } : null;
}
