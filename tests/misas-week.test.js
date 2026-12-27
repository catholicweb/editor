import { describe, it, expect } from 'vitest';
import { compareWithMisas, eventKind } from '../docs/.vitepress/theme/lib/misas-compare.js';
import { planFix, applyFix } from '../docs/.vitepress/theme/lib/misas-week.js';

const place = { id: 'a', name: 'Oskotz', misasUri: 'x' };
const week = ['2027-01-11', '2027-01-12', '2027-01-13', '2027-01-14', '2027-01-15', '2027-01-16', '2027-01-17'];

function run(events, misas = {}, defaults) {
  const config = { info: { places: [place] }, calendar: { events: { list: events } }, 'event-types': { list: [{ id: 'mass', defaults }] } };
  const check = { week, places: [{ id: 'a', name: 'Oskotz', misasUri: 'x', misas }] };
  const diff = () => compareWithMisas(config, check, '2026-12-27').different[0];
  const plan = planFix(diff()?.diffs || []);
  let n = 0;
  return { plan, apply: () => applyFix(events, place, plan.ops, () => `n${n++}`, eventKind(config, 'mass')), diff };
}
const mass = (extra) => ({ id: 'e', type: 'mass', location: 'a', times: '17:00', ...extra });

describe('misas.org weekly fix', () => {
  it('matches a Mass on one week of the month', () => {
    expect(run([mass({ rrule: ['sa', 'week1'] })], { '2027-01-16': ['17:00@1'] }).diff()).toBeUndefined();
  });

  it('changes the weeks, keeping the title', () => {
    const events = [mass({ rrule: ['sa'], title: 'Misa del pueblo' })];
    const r = run(events, { '2027-01-16': ['17:00@1'] });
    expect(r.plan.ops.map((o) => o.label)).toEqual(['Sábados: cambiar 17:00 por 17:00 (1ª semana del mes)']);
    r.apply();
    expect(events).toMatchObject([{ rrule: ['sa', 'week1'], title: 'Misa del pueblo' }]);
    expect(r.diff()).toBeUndefined();
  });

  it('removes a Mass that misas.org does not have, leaving other places, times and days', () => {
    const events = [mass({ location: ['a', 'b'], times: ['10:00', '17:00'], rrule: ['mo,tu,we,th,fr'] })];
    const misas = Object.fromEntries(week.slice(0, 5).map((d) => [d, ['10:00', '17:00']]));
    misas['2027-01-15'] = ['10:00'];
    const r = run(events, misas);
    r.apply();
    expect(events.find((e) => e.location === 'b').times).toEqual(['10:00', '17:00']);
    expect(r.diff()).toBeUndefined();
  });

  it('removes a Mass whose days come from the event type', () => {
    const events = [mass({})];
    const r = run(events, {}, { rrule: ['su'] });
    r.apply();
    expect(events).toEqual([]);
  });

  it('compares adoration apart from the Masses, and deletes what misas.org lacks', () => {
    const events = [mass({ rrule: ['mo'] }), { id: 'x', type: 'other', title: 'Adoración', location: 'a', times: '20:00', rrule: ['th'] }];
    const config = { info: { places: [place] }, calendar: { events: { list: events } } };
    const check = { week, places: [{ id: 'a', name: 'Oskotz', misasUri: 'x', misas: { '2027-01-11': ['17:00'] }, adoration: { misas: {} } }] };
    const [diff, ...others] = compareWithMisas(config, check, '2026-12-27').different;
    expect([diff.kind, others.length]).toEqual(['adoration', 0]);
    const plan = planFix(diff.diffs, 'adoration', false);
    expect(plan.ops.map((o) => o.label)).toEqual(['Jueves: quitar la adoración de las 20:00']);
    applyFix(events, place, plan.ops, () => 'n', eventKind(config, 'adoration'));
    expect(events.map((e) => e.id)).toEqual(['e']);
  });
});
