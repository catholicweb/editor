// Matches the person said were wrong («No es este lugar»), so that automatic matching does
// not put them back. Remembered in this browser only.
const key = (site, slug, place) => `${site}-rejected:${slug}:${place}`;

export function rejectMatch(site, slug, place, id) {
  try { localStorage.setItem(key(site, slug, place), id); } catch { /* no storage */ }
}

export function isRejected(site, slug, place, id) {
  try { return localStorage.getItem(key(site, slug, place)) === id; } catch { return false; }
}
