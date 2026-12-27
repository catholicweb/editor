// Compares the site's `mass` events, as they are in the editor right now, with the
// misas.org times that the last build published in misas-check.json.

import { slots, weeksOf } from './misas-week.js';

const DAYS = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'];
const list = (v) => (Array.isArray(v) ? v : v ? [v] : []);
const fold = (s) => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
const toISO = (s) => (String(s).includes('/') ? String(s).split('/').reverse().map((p) => p.padStart(2, '0')).join('-') : String(s).slice(0, 10));
const isEmpty = (v) => v === '' || (Array.isArray(v) && v.every((x) => x === ''));
// A pasted link and the bare uri name the same church.
const uriOf = (v) => String(v ?? '').trim().replace(/[?#].*$/, '').replace(/\/+$/, '').split('/').pop();

/** Mass events with their type's defaults applied, as the site builds them. */
function massEvents(config, today) {
  const type = list(config?.['event-types']?.list).find((t) => fold(t?.id) === 'mass');
  return list(config?.calendar?.events?.list)
    .filter((ev) => fold(ev?.type) === 'mass')
    .map((ev) => {
      const e = { ...(type?.defaults || {}), ...Object.fromEntries(Object.entries(ev).filter(([, v]) => !isEmpty(v))) };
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
  const events = massEvents(config, today).filter((e) => e.byday.length); // the weekly pattern only
  for (const place of list(config?.info?.places)) {
    if (!place?.name) continue;
    const mine = events.filter((e) => e.locations.some((l) => l === place.id || fold(l) === fold(place.name)));
    const found = list(check.places).find((p) => ((p.id && p.id === place.id) || fold(p.name) === fold(place.name)) && (!place.misasUri || p.misasUri === uriOf(place.misasUri)));
    if (found) {
      const diffs = check.week
        .map((date) => ({
          date,
          web: slots(mine.filter((e) => onWeekday(e, date)).flatMap((e) => e.times.map((t) => [t, e.weeks]))),
          misas: found.misas?.[date] || [],
        }))
        .filter((d) => d.web.join() !== d.misas.join());
      if (diffs.length) out.different.push({ name: place.name, address: place.address || '', misasUri: found.misasUri, diffs, place, listsTimes: Object.values(found.misas || {}).some((t) => t.length) });
    } else if (!place.geo && !place.misasUri) out.noGeo.push(place.name);
    else if (!mine.length) out.noMasses.push(place.name);
    else if (!place.misasUri) out.unmatched.push(place.name);
    else out.pending.push(place.name);
  }
  return out;
}
