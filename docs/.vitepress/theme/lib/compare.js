// One comparison for every site: the same fields, always compared, with the same rules.
// A site hands in `theirs`: { field: value or list }. A field it cannot tell is left out
// (undefined); one it could tell but does not have is empty.
import { contactsOf, network, phone, sameAddress, web } from './contacts.js';
import { cleanPlaceName } from './place-name.js';
import { meters } from './misas-api.js';
import { foldText } from './fold.js';

export const FIELDS = [
  ['name', 'Nombre'], ['address', 'Dirección'], ['geo', 'Ubicación'], ['phone', 'Teléfono'], ['email', 'Email'], ['web', 'Web'],
  ['facebook', 'Facebook'], ['youtube', 'YouTube'], ['instagram', 'Instagram'], ['twitter', 'Twitter'],
];
const FAR = 100; // metres

const list = (v) => [].concat(v ?? []).map((x) => String(x ?? '').trim()).filter(Boolean);
export const point = (v) => {
  const [lat, lon] = String(v ?? '').split(',').map((s) => parseFloat(s));
  return Number.isFinite(lat) && Number.isFinite(lon) ? { lat, lon } : null;
};

/** Our value of each field: the place's own, else the shared one of the Datos tab. */
export function ourValues(place, info = {}, site = '') {
  const mine = contactsOf(place);
  const general = contactsOf(info);
  const pick = (of) => (of(mine).length ? { values: of(mine) } : { values: of(general), shared: of(general).length > 0 });
  const ofNetwork = (name) => pick((c) => c.social.filter((s) => network(s) === name));
  // Our website is the generated page; one listed by hand is accepted too.
  const listed = [...mine.webs, ...general.webs];
  const webValues = [...list(site), ...listed];
  return {
    name: { values: list(place.fullName || place.name) }, // the real name, not our nickname
    address: { values: list(place.address) },
    geo: { values: point(place.geo) ? [String(place.geo).trim()] : [] },
    phone: pick((c) => c.phones),
    email: pick((c) => c.emails),
    web: { values: webValues, shown: webValues.slice(0, 1), shared: !site && !mine.webs.length && general.webs.length > 0 },
    facebook: ofNetwork('facebook'),
    youtube: ofNetwork('youtube'),
    instagram: ofNetwork('instagram'),
    twitter: ofNetwork('twitter'),
  };
}

const EQUAL = {
  name: (a, b) => foldText(cleanPlaceName(a)) === foldText(cleanPlaceName(b)),
  address: (a, b) => sameAddress(a, b) || sameAddress(b, a),
  geo: (a, b) => meters(point(a), point(b)) <= FAR,
  phone: (a, b) => phone(a) === phone(b),
  email: (a, b) => a.toLowerCase() === b.toLowerCase(),
};

/**
 * [{ key, label, state, here, there, shared, info }]. `state` is 'same', 'different',
 * 'missingThere', 'missingHere' or 'unavailable'. Empty on both sides gives no row.
 * `info` rows are shown but do not count as something to correct: the name, until the place has a full name.
 */
export function compare(place, theirs, info = {}, site = '') {
  const ours = ourValues(place, info, site);
  return FIELDS.flatMap(([key, label]) => {
    const { values, shown = values, shared = false } = ours[key];
    const there = list(theirs[key]);
    let state;
    if (theirs[key] === undefined) state = values.length ? 'unavailable' : '';
    else if (!there.length) state = values.length ? 'missingThere' : '';
    else if (!values.length) state = 'missingHere';
    else state = there.some((t) => values.some((o) => (EQUAL[key] || ((a, b) => web(a) === web(b)))(o, t))) ? 'same' : 'different';
    if (!state) return [];
    const row = { key, label, state, here: shown.join(', '), there: there.join(', '), shared, info: key === 'name' && !place.fullName };
    if (key === 'geo' && state === 'different') row.distance = Math.round(meters(point(values[0]), point(there[0])));
    return [row];
  });
}

/** The rows worth showing, and those that need a correction. */
export const shownRows = (rows) => rows.filter((r) => r.state !== 'same' && r.state !== 'unavailable');
export const toCorrect = (rows) => shownRows(rows).filter((r) => !r.info);
/** Whether some of the rows is about one of the chosen fields (an OR); no field chosen matches everything. */
export const matchesFields = (rows, fields) => !fields.length || rows.some((r) => fields.includes(r.key));
/** Only the rows about the chosen fields; no field chosen keeps them all. */
export const pickFields = (rows, fields) => (fields.length ? rows.filter((r) => fields.includes(r.key)) : rows);

// A difference marked as correct is kept on the place, as «site|field|fingerprint of what that site
// says»: it comes back if the site later says something else. Only a fingerprint is kept, never the
// text itself, because Google's terms do not allow storing what it says. `source` is 'google' or 'misas'.
const fingerprint = (text) => {
  let h = 5381;
  for (const c of String(text ?? '')) h = ((h * 33) ^ c.codePointAt(0)) >>> 0;
  return h.toString(36);
};
const ignoreKey = (source, row) => `${source}|${row.key}|${fingerprint(row.there)}`;
const ignoredKeys = (place) => [].concat(place?.ignoredDiffs ?? []);
export const isIgnored = (place, source, row) => ignoredKeys(place).includes(ignoreKey(source, row));
/** The rows that are not marked as correct. */
export const withoutIgnored = (rows, place, source) => rows.filter((r) => !isIgnored(place, source, r));
/** The differences that are currently marked as correct. */
export const ignoredRows = (rows, place, source) => shownRows(rows).filter((r) => isIgnored(place, source, r));
export function ignoreRow(place, source, row) {
  if (!isIgnored(place, source, row)) place.ignoredDiffs = [...ignoredKeys(place), ignoreKey(source, row)];
}
/** Shows again every difference marked as correct for that site. */
export function restoreIgnored(place, source) {
  place.ignoredDiffs = ignoredKeys(place).filter((k) => !k.startsWith(`${source}|`));
}

export function rowText(r, site) {
  const here = r.key === 'geo' && r.here ? 'la del editor' : r.here || 'nada';
  const there = r.distance !== undefined ? `a ${r.distance} m` : r.there || 'nada';
  return `${r.label}: aquí ${here}${r.shared ? ' (de Datos)' : ''}; en ${site} ${there}`;
}
