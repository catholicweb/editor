import { describe, it, expect } from 'vitest';
import { compare, toCorrect, rowText, FIELDS, withoutIgnored, ignoredRows, ignoreRow, restoreIgnored } from '../docs/.vitepress/theme/lib/compare.js';
import { fromGoogle } from '../docs/.vitepress/theme/lib/sites/google.js';
import { fromMisas } from '../docs/.vitepress/theme/lib/sites/misas.js';

// [field, our value, their matching value, their other value]
const CASES = [
  ['name', 'San Pedro', 'Parroquia de San Pedro', 'San Juan'],
  ['address', 'C. Mayor 1', 'Calle Mayor, 1, Galar', 'Plaza Nueva 2'],
  ['geo', '42.7600, -1.6500', '42.7601, -1.6500', '42.7700, -1.6500'],
  ['phone', '948 123 456', '+34 948123456', '600 000 000'],
  ['email', 'a@b.es', 'A@B.es', 'c@d.es'],
  ['web', 'parroquia.es', 'https://www.parroquia.es/', 'otra.es'],
  ['facebook', 'facebook.com/a', 'https://fb.com/a', 'facebook.com/b'],
  ['youtube', 'youtube.com/@a', 'https://www.youtube.com/@a', 'youtube.com/@b'],
  ['instagram', 'instagram.com/a', 'https://instagram.com/a/', 'instagram.com/b'],
  ['twitter', 'x.com/a', 'https://twitter.com/a', 'x.com/b'],
];
const placeWith = (key, v) => (['name', 'address', 'geo'].includes(key) ? { [key]: v } : { social: [v] });
const stateOf = (key, ours, theirs) => compare(ours ? placeWith(key, ours) : {}, { [key]: theirs }).find((r) => r.key === key)?.state;

describe('compare', () => {
  it('has a case for every field', () => expect(CASES.map((c) => c[0])).toEqual(FIELDS.map((f) => f[0])));
  it.each(CASES)('%s in every state', (key, ours, same, other) => {
    expect(stateOf(key, ours, same)).toBe('same');
    expect(stateOf(key, ours, other)).toBe('different');
    expect(stateOf(key, ours, '')).toBe('missingThere');
    expect(stateOf(key, '', other)).toBe('missingHere');
    expect(stateOf(key, ours, undefined)).toBe('unavailable');
    expect(stateOf(key, '', '')).toBeUndefined();
  });
  it('uses the shared contact when the place has none, in every place', () => {
    const [row] = compare({}, { phone: '' }, { social: ['948 123 456'] });
    expect(row).toMatchObject({ state: 'missingThere', shared: true });
    expect(rowText(row, 'misas.org')).toBe('Teléfono: aquí 948 123 456 (de Datos); en misas.org nada');
  });
  it('prefers the place own contact', () => {
    expect(compare({ social: ['600 000 000'] }, { phone: '948 123 456' }, { social: ['948 123 456'] })[0].state).toBe('different');
  });
  it('ignores collaborators', () => {
    expect(compare({}, { phone: '' }, { collaborators: [{ phonenumber: '600 000 000' }] })).toEqual([]);
  });
  it('does not ask to correct a name', () => expect(toCorrect(compare({ name: 'Galar' }, { name: 'San Pedro' }))).toEqual([]));
  it('a difference marked as correct is hidden while the site says the same, and comes back if it changes', () => {
    const place = { social: ['948 123 456'] };
    const rows = (theirs) => compare(place, { phone: theirs });
    const phoneRow = () => rows('600 000 000').find((r) => r.key === 'phone');
    expect(toCorrect(withoutIgnored(rows('600 000 000'), place, 'google'))).toHaveLength(1);
    ignoreRow(place, 'google', phoneRow());
    expect(place.ignoredDiffs).toHaveLength(1);
    expect(place.ignoredDiffs[0]).toMatch(/^google\|phone\|[0-9a-z]+$/);
    expect(place.ignoredDiffs[0]).not.toContain('600'); // a fingerprint, not what Google said
    expect(withoutIgnored(rows('600 000 000'), place, 'google')).toEqual([]);
    expect(ignoredRows(rows('600 000 000'), place, 'google').map((r) => r.key)).toEqual(['phone']);
    // the other site, and a new value, are not covered
    expect(withoutIgnored(rows('600 000 000'), place, 'misas')).toHaveLength(1);
    expect(withoutIgnored(rows('611 111 111'), place, 'google')).toHaveLength(1);
  });
  it('ignoring twice stores it once; restoring clears only that site', () => {
    const place = {};
    const row = { key: 'web', there: 'a.es' };
    ignoreRow(place, 'google', row);
    ignoreRow(place, 'google', row);
    ignoreRow(place, 'misas', row);
    expect(place.ignoredDiffs).toHaveLength(2);
    expect(place.ignoredDiffs.map((k) => k.split('|')[0])).toEqual(['google', 'misas']);
    restoreIgnored(place, 'google');
    expect(place.ignoredDiffs).toHaveLength(1);
    expect(place.ignoredDiffs[0]).toMatch(/^misas\|web\|/);
  });
  it('compares the full name, not the nickname', () => {
    const same = compare({ name: 'Galar', fullName: 'Parroquia de San Pedro' }, { name: 'San Pedro' }).find((r) => r.key === 'name');
    expect(same.state).toBe('same');
    const other = compare({ name: 'San Pedro', fullName: 'Parroquia de San Juan' }, { name: 'San Pedro' }).find((r) => r.key === 'name');
    expect(other).toMatchObject({ state: 'different', here: 'Parroquia de San Juan', info: false });
  });
  it('asks to correct a full name that differs', () => {
    expect(toCorrect(compare({ name: 'Galar', fullName: 'San Juan' }, { name: 'San Pedro' })).map((r) => r.key)).toEqual(['name']);
  });
});

describe('sites', () => {
  it('Google cannot tell email nor social links', () => {
    const rows = compare({ social: ['a@b.es', 'instagram.com/a'] }, fromGoogle({}));
    expect(rows.map((r) => r.state)).toEqual(['unavailable', 'unavailable']);
  });
  it('misas.org gives coordinates only when the church was found around', () => {
    expect(fromMisas({}).geo).toBeUndefined();
    expect(fromMisas({}, { lat: 1, long: 2 }).geo).toBe('1, 2');
  });
});
