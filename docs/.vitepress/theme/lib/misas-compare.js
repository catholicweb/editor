// Compares the site's Mass and adoration events, as they are in the editor right now, with
// the misas.org times that the last build published in misas-check.json.

import { slots, weeksOf } from './misas-week.js';

const DAYS = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'];
const list = (v) => (Array.isArray(v) ? v : v ? [v] : []);
const fold = (s) => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
const toISO = (s) => (String(s).includes('/') ? String(s).split('/').reverse().map((p) => p.padStart(2, '0')).join('-') : String(s).slice(0, 10));
const isEmpty = (v) => v === '' || (Array.isArray(v) && v.every((x) => x === ''));
// A pasted link and the bare uri name the same church.
const uriOf = (v) => String(v ?? '').trim().replace(/[?#].*$/, '').replace(/\/+$/, '').split('/').pop();

// Adoration has no fixed type id: it is recognised by the name of the type or of the event.
// Same rule as web-template's misasCheck.js.
const saysAdoration = (...names) => names.some((n) => fold(n).includes('adora'));

/** Which events are Masses or adoration: { covers(event), defaultsOf(event), type (for new ones) }. */
export function eventKind(config, kind) {
  const types = list(config?.['event-types']?.list);
  const typeOf = (ev) => types.find((t) => fold(t?.id) === fold(ev?.type));
  const defaultsOf = (ev) => typeOf(ev)?.defaults || {};
  const isMass = (ev) => fold(ev?.type) === 'mass';
  if (kind === 'mass') return { covers: isMass, defaultsOf, type: 'mass' };
  const adoration = types.filter((t) => saysAdoration(t?.id, t?.label, t?.defaults?.title, t?.defaults?.name));
  return {
    covers: (ev) => !isMass(ev) && (adoration.includes(typeOf(ev)) || saysAdoration(ev?.type, ev?.title)),
    defaultsOf,
    type: adoration[0]?.id,
  };
}

/** Events of one kind with their type's defaults applied, as the site builds them. */
function siteEvents(config, { covers, defaultsOf }, today) {
  return list(config?.calendar?.events?.list)
    .filter((ev) => ev && covers(ev))
    .map((ev) => {
      const e = { ...defaultsOf(ev), ...Object.fromEntries(Object.entries(ev).filter(([, v]) => !isEmpty(v))) };
      // "mo,tu,we,th,fr" (Lun a vie) is stored as one value.
      const rules = list(e.rrule).join(',').split(',').map((r) => r.trim().toUpperCase()).filter(Boolean);
      return {
        times: list(e.times).join('||').split('||').filter(Boolean),
        dates: list(e.date).filter(Boolean).map(toISO).filter((d) => d >= today).sort(),
        byday: rules.filter((r) => DAYS.includes(r)),
        weeks: weeksOf(rules.map((r) => r.toLowerCase())),
        except: list(e.except).filter(Boolean).map(toISO),
        locations: list(e.location).filter(Boolean),
      };
    });
}

// The weeks of the month are part of the time, so only the weekday is looked at here.
function onWeekday(ev, date) {
  if (ev.except.includes(date)) return false;
  if (!ev.byday.includes(DAYS[new Date(date).getUTCDay()])) return false;
  return !ev.dates.length || date >= ev.dates[0];
}

export function compareWithMisas(config, check, today = new Date().toISOString().slice(0, 10)) {
  const out = { different: [], unmatched: [], noGeo: [], noMasses: [], pending: [] };
  // The weekly pattern only.
  const kinds = ['mass', 'adoration'].map((kind) => ({ kind, events: siteEvents(config, eventKind(config, kind), today).filter((e) => e.byday.length) }));
  for (const place of list(config?.info?.places)) {
    if (!place?.name) continue;
    const here = (e) => e.locations.some((l) => l === place.id || fold(l) === fold(place.name));
    const found = list(check.places).find((p) => ((p.id && p.id === place.id) || fold(p.name) === fold(place.name)) && (!place.misasUri || p.misasUri === uriOf(place.misasUri)));
    if (found) {
      for (const { kind, events } of kinds) {
        // `masses: false`: the build found only adoration here.
        const side = kind === 'adoration' ? found.adoration : found.masses === false ? null : found;
        if (!side) continue;
        const mine = events.filter(here);
        const diffs = check.week
          .map((date) => ({
            date,
            web: slots(mine.filter((e) => onWeekday(e, date)).flatMap((e) => e.times.map((t) => [t, e.weeks]))),
            misas: side.misas?.[date] || [],
          }))
          .filter((d) => d.web.join() !== d.misas.join());
        if (diffs.length) out.different.push({ key: `${place.name}|${kind}`, kind, name: place.name, address: place.address || '', misasUri: found.misasUri, notes: side.notes || [], diffs, place });
      }
    } else if (!place.geo && !place.misasUri) out.noGeo.push(place.name);
    else if (!kinds.some((k) => k.events.some(here))) out.noMasses.push(place.name);
    else if (!place.misasUri) out.unmatched.push(place.name);
    else out.pending.push(place.name);
  }
  return out;
}
