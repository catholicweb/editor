// The comparison is between weekly patterns, so it is described with weekdays, never dates,
// and "fix my calendar" edits the repeating events.

const TOKENS = ['su', 'mo', 'tu', 'we', 'th', 'fr', 'sa']; // Date#getUTCDay order
const ORDER = [1, 2, 3, 4, 5, 6, 0]; // Monday first
const NAMES = ['domingos', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábados'];
const list = (v) => (Array.isArray(v) ? v : v ? [v] : []);
const times = (t) => t.join(', ') || 'sin misa';
// "mo,tu,we,th,fr" (Lun a vie) is stored as one value.
const tokensOf = (e) => list(e.rrule).join(',').toLowerCase().split(',').map((r) => r.trim()).filter(Boolean);

/** "Lunes a viernes", "Martes y jueves", "Domingos". */
export function dayLabel(weekdays) {
  const at = weekdays.map((d) => ORDER.indexOf(d)).sort((a, b) => a - b);
  const names = at.map((i) => NAMES[ORDER[i]]);
  const run = at.length > 2 && at.every((v, i) => !i || v === at[i - 1] + 1);
  const text = run ? `${names[0]} a ${names[names.length - 1]}` : names.length > 1 ? `${names.slice(0, -1).join(', ')} y ${names[names.length - 1]}` : names[0] || '';
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** Days with the same difference go together: [{ label, web, misas }] (texts). */
export function groupDiffs(diffs) {
  const groups = new Map();
  for (const d of diffs) {
    const key = `${d.web.join()}|${d.misas.join()}`;
    const g = groups.get(key) || { days: [], web: times(d.web), misas: times(d.misas) };
    g.days.push(new Date(d.date).getUTCDay());
    groups.set(key, g);
  }
  return [...groups.values()]
    .sort((a, b) => Math.min(...a.days.map((x) => ORDER.indexOf(x))) - Math.min(...b.days.map((x) => ORDER.indexOf(x))))
    .map((g) => ({ label: dayLabel(g.days), web: g.web, misas: g.misas }));
}

const normTime = (value) => {
  const m = /^\s*(\d{1,2})[:.](\d{2})/.exec(String(value ?? ''));
  return m ? `${m[1].padStart(2, '0')}:${m[2]}` : '';
};

/**
 * What would make the calendar match misas.org for one place. Only simple events are changed
 * (this place only, one time, plain weekdays); the rest is reported to be edited by hand.
 */
export function planFix(events, place, diffs) {
  const here = (e) => list(e.location).some((l) => l === place.id || l === place.name);
  const removals = new Map(); // event -> weekday tokens to drop
  const additions = new Map(); // time -> weekday tokens
  const manual = [];
  for (const d of diffs) {
    const day = new Date(d.date).getUTCDay();
    const token = TOKENS[day];
    for (const time of d.web.filter((t) => !d.misas.includes(t))) {
      const found = list(events).filter((e) => e.type === 'mass' && here(e) && tokensOf(e).includes(token) && list(e.times).map(normTime).includes(time));
      const simple = (e) => list(e.location).length === 1 && list(e.times).length === 1 && !list(e.date).filter(Boolean).length && tokensOf(e).every((r) => TOKENS.includes(r));
      if (found.length && found.every(simple)) for (const e of found) removals.set(e, [...(removals.get(e) || []), token]);
      else manual.push(`${dayLabel([day])}: quitar ${time}`);
    }
    for (const time of d.misas.filter((t) => !d.web.includes(t))) additions.set(time, [...(additions.get(time) || []), token]);
  }
  const label = (tokens) => dayLabel(tokens.map((t) => TOKENS.indexOf(t)));
  const lines = [
    ...[...removals].map(([e, tokens]) => `${label(tokens)}: quitar la misa de las ${normTime(list(e.times)[0])}`),
    ...[...additions].map(([time, tokens]) => `${label(tokens)}: añadir misa a las ${time}`),
  ];
  return { removals, additions, manual, lines };
}

/** Apply a plan to the events array, in place. */
export function applyFix(events, place, plan, newId) {
  for (const [event, tokens] of plan.removals) {
    const left = tokensOf(event).filter((r) => !tokens.includes(r));
    if (left.length) event.rrule = left;
    else events.splice(events.indexOf(event), 1);
  }
  for (const [time, tokens] of plan.additions) events.push({ id: newId(), type: 'mass', location: place.id, times: time, rrule: tokens });
}
