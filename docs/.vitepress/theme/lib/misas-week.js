// The comparison is between weekly patterns, so it is described with weekdays, never dates,
// and "fix my calendar" edits the repeating events.
//
// A time is written "19:00" when it is every week, and "19:00@1,3" when it is only on those
// weeks of the month (-1 = the last one). Same format as web-template's misasCheck.js.

const TOKENS = ['su', 'mo', 'tu', 'we', 'th', 'fr', 'sa']; // Date#getUTCDay order
const ORDER = [1, 2, 3, 4, 5, 6, 0]; // Monday first
const NAMES = ['domingos', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábados'];
const EVERY = [1, 2, 3, 4, 5];
const list = (v) => (Array.isArray(v) ? v : v ? [v] : []);
const fold = (s) => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
const join = (a) => (a.length > 1 ? `${a.slice(0, -1).join(', ')} y ${a[a.length - 1]}` : a[0] || '');

// "mo,tu,we,th,fr" (Lun a vie) is stored as one value.
export const tokensOf = (rrule) => list(rrule).join(',').toLowerCase().split(',').map((r) => r.trim()).filter(Boolean);
export const weeksOf = (tokens) => tokens.map((t) => /^week([1-5]|last)$/.exec(t)?.[1]).filter(Boolean).map((w) => (w === 'last' ? -1 : Number(w)));

export const normTime = (value) => {
  const m = /^\s*(\d{1,2})[:.](\d{2})/.exec(String(value ?? ''));
  return m ? `${m[1].padStart(2, '0')}:${m[2]}` : '';
};

/** [[time, weeks]] (no weeks = every week) -> sorted entries, one per time. */
export function slots(pairs) {
  const byTime = new Map();
  for (const [time, weeks] of pairs) {
    const t = normTime(time);
    if (!t) continue;
    const set = byTime.get(t) || new Set();
    for (const w of weeks.length ? weeks : EVERY) set.add(w);
    byTime.set(t, set);
  }
  return [...byTime]
    .map(([t, set]) => (EVERY.every((w) => set.has(w)) ? t : `${t}@${[...set].sort((a, b) => a - b).join()}`))
    .sort();
}

const split = (slot) => {
  const [time, weeks] = slot.split('@');
  return { time, weeks: weeks ? weeks.split(',').map(Number) : [] };
};

/** "19:00 (1ª y 3ª semana del mes)". */
export function slotText(slot) {
  const { time, weeks } = split(slot);
  if (!weeks.length) return time;
  const names = weeks.map((w) => (w === -1 ? 'última' : w < 0 ? `${-w}ª desde el final` : `${w}ª`));
  return `${time} (${join(names)} semana del mes)`;
}

const times = (t, kind) => t.map(slotText).join(', ') || (kind === 'adoration' ? 'sin adoración' : 'sin misa');

/** "Lunes a viernes", "Martes y jueves", "Domingos". */
export function dayLabel(weekdays) {
  const at = weekdays.map((d) => ORDER.indexOf(d)).sort((a, b) => a - b);
  const names = at.map((i) => NAMES[ORDER[i]]);
  const run = at.length > 2 && at.every((v, i) => !i || v === at[i - 1] + 1);
  const text = run ? `${names[0]} a ${names[names.length - 1]}` : join(names);
  return text.charAt(0).toUpperCase() + text.slice(1);
}

const firstDay = (days) => Math.min(...days.map((d) => ORDER.indexOf(d)));

/** Days with the same difference go together: [{ label, web, misas }] (texts). */
export function groupDiffs(diffs, kind = 'mass') {
  const groups = new Map();
  for (const d of diffs) {
    const key = `${d.web.join(';')}|${d.misas.join(';')}`;
    const g = groups.get(key) || { days: [], web: times(d.web, kind), misas: times(d.misas, kind) };
    g.days.push(new Date(d.date).getUTCDay());
    groups.set(key, g);
  }
  return [...groups.values()]
    .sort((a, b) => firstDay(a.days) - firstDay(b.days))
    .map((g) => ({ label: dayLabel(g.days), web: g.web, misas: g.misas }));
}

/**
 * The changes that would make the calendar match misas.org for one place (Masses or adoration):
 * { ops: [{ time, days, from, to, label }], manual: [text] }. Without `canAdd` (no event type
 * to create them with) new times are left to be added by hand.
 */
export function planFix(diffs, kind = 'mass', canAdd = true) {
  const noun = kind === 'adoration' ? 'adoración' : 'misa';
  const groups = new Map();
  const manual = [];
  for (const d of diffs) {
    const day = new Date(d.date).getUTCDay();
    const mine = new Map(d.web.map((s) => [split(s).time, s]));
    const theirs = new Map(d.misas.map((s) => [split(s).time, s]));
    for (const time of new Set([...mine.keys(), ...theirs.keys()])) {
      const from = mine.get(time) || null;
      const to = theirs.get(time) || null;
      if (from === to) continue;
      // The calendar says "last week of the month" (weeklast), but not "2nd from the end".
      if (to && (split(to).weeks.some((w) => w < -1) || (!from && !canAdd))) {
        manual.push(`${dayLabel([day])}: ${noun} ${slotText(to)}`);
        continue;
      }
      const key = `${from}|${to}|${time}`;
      const op = groups.get(key) || { time, from, to, days: [] };
      op.days.push(day);
      groups.set(key, op);
    }
  }
  const ops = [...groups.values()]
    .sort((a, b) => firstDay(a.days) - firstDay(b.days) || a.time.localeCompare(b.time))
    .map((op) => {
      const days = dayLabel(op.days);
      const label = !op.to
        ? `${days}: quitar la ${noun} de las ${slotText(op.from)}`
        : !op.from
          ? `${days}: añadir ${noun} a las ${slotText(op.to)}`
          : `${days}: cambiar ${slotText(op.from)} por ${slotText(op.to)}`;
      return { ...op, label };
    });
  return { ops, manual };
}

const one = (a) => (a.length === 1 ? a[0] : a);

/**
 * Apply the changes to the events array, in place. An event that also covers other places,
 * days or times is split, so that only what differs changes. `kind` (see eventKind) says
 * which events are compared, their defaults and the type of new ones.
 */
export function applyFix(events, place, ops, newId, kind) {
  const value = (e, k) => (e[k] === undefined || e[k] === '' || (Array.isArray(e[k]) && e[k].every((x) => x === '')) ? kind.defaultsOf(e)[k] : e[k]);
  const here = (l) => l === place.id || fold(l) === fold(place.name);
  const removals = new Map(); // event -> Set of "weekday time"
  const sources = new Map(); // op -> an event it replaces, whose title, notes... are kept
  for (const op of ops.filter((o) => o.from)) {
    for (const e of events) {
      if (!kind.covers(e) || !list(value(e, 'location')).some(here)) continue;
      if (!list(value(e, 'times')).join('||').split('||').map(normTime).includes(op.time)) continue;
      const tokens = tokensOf(value(e, 'rrule'));
      for (const day of op.days.filter((d) => tokens.includes(TOKENS[d]))) {
        if (!removals.has(e)) removals.set(e, new Set());
        removals.get(e).add(`${day} ${op.time}`);
        sources.set(op, e);
      }
    }
  }
  const added = ops.filter((o) => o.to).map((op) => {
    const { id, location, times: t, rrule, date, except, ...rest } = sources.get(op) || {};
    const weeks = split(op.to).weeks.map((w) => (w === -1 ? 'weeklast' : `week${w}`));
    return { ...rest, id: newId(), type: rest.type || kind.type, location: place.id, times: op.time, rrule: [...op.days.map((d) => TOKENS[d]), ...weeks] };
  });

  for (const [event, gone] of removals) {
    const locations = list(value(event, 'location'));
    const tokens = tokensOf(value(event, 'rrule'));
    const dates = list(event.date).filter(Boolean);
    const byRule = new Map(); // remaining rrule -> times that keep it
    for (const time of list(value(event, 'times')).join('||').split('||').filter(Boolean)) {
      const left = tokens.filter((t) => !gone.has(`${TOKENS.indexOf(t)} ${normTime(time)}`));
      const key = left.join();
      byRule.set(key, [...(byRule.get(key) || []), time]);
    }
    const pieces = [];
    const others = locations.filter((l) => !here(l));
    if (others.length) pieces.push({ ...event, location: one(others) });
    const mine = one(locations.filter(here));
    for (const [rule, t] of byRule) {
      const left = rule ? rule.split(',') : [];
      // Without weekdays it only stays if it also has a date on a day that was not removed.
      const dated = dates.some((d) => {
        const iso = String(d).includes('/') ? String(d).split('/').reverse().join('-') : d;
        return ![...gone].some((g) => g.startsWith(`${new Date(iso).getUTCDay()} `));
      });
      if (left.some((x) => TOKENS.includes(x)) || dated) pieces.push({ ...event, location: mine, times: one(t), rrule: left });
    }
    pieces.forEach((p, i) => { if (i) p.id = newId(); });
    events.splice(events.indexOf(event), 1, ...pieces);
  }
  events.push(...added);
}
