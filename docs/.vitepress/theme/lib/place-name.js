// Names of places: how they are shortened for display and how a typed search matches them.
import { foldText } from './fold.js';

const PREFIX = /^\s*(?:iglesia|parroquia)(?:\s+parroquial)?(?:\s+del?)?\s+/i;
const GENERIC = new Set(['iglesia', 'parroquia', 'parroquial', 'ermita', 'capilla', 'de', 'del']);

/** «Iglesia de San Pedro» -> «San Pedro». Only the start of the name is touched. */
export function cleanPlaceName(name) {
  const full = String(name ?? '').trim();
  const short = full.replace(PREFIX, '') || full;
  return short.charAt(0).toUpperCase() + short.slice(1);
}

/** Every word typed is in the text; «iglesia», «parroquia» and the like are not required. */
export function matchesQuery(query, text) {
  const there = foldText(text);
  return foldText(query).split(/\s+/).filter((w) => w && !GENERIC.has(w)).every((w) => there.includes(w));
}
