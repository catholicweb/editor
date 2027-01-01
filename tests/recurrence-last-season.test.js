import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import yaml from 'js-yaml';
import { expandRRule, recurrenceLabel, isFrequentRecurrence } from '../docs/.vitepress/theme/lib/calendar.js';
import { weeksOf } from '../docs/.vitepress/theme/lib/misas-week.js';

const iso = (ds) => ds.map((d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`);
// Monday-based weeks: 2027-01-25 (contains Sunday the 31st), 2027-01-18
const week = (y, m, d) => new Date(y, m - 1, d);

describe('pages.yml rrule chips', () => {
  it('offers the last week and the summer / winter timetables', () => {
    const text = fs.readFileSync('docs/public/_pages.yml', 'utf8');
    expect(() => yaml.load(text)).not.toThrow();
    for (const v of ['weeklast', 'summer', 'winter']) expect(text).toContain(`value: "${v}"`);
  });
});

describe('weeklast', () => {
  it('fires on the last weekday of the month only', () => {
    expect(iso(expandRRule(['su', 'weeklast'], '', week(2027, 1, 25)))).toEqual(['2027-01-31']);
    expect(iso(expandRRule(['su', 'weeklast'], '', week(2027, 1, 18)))).toEqual([]);
    // February 2027 has no 5th Sunday but has a last one
    expect(iso(expandRRule(['su', 'weeklast'], '', week(2027, 2, 22)))).toEqual(['2027-02-28']);
  });
  it('combines with a numbered week', () => {
    expect(iso(expandRRule(['su', 'week1', 'weeklast'], '', week(2027, 1, 25)))).toEqual(['2027-01-31']);
    expect(iso(expandRRule(['su', 'week1', 'weeklast'], '', week(2027, 1, 4)))).toEqual([]);
    expect(iso(expandRRule(['su', 'week1', 'weeklast'], '', week(2026, 12, 28)))).toEqual(['2027-01-03']);
  });
  it('has a badge and counts as frequent', () => {
    expect(recurrenceLabel(['su', 'weeklast'])).toBe('Últ. D');
    expect(isFrequentRecurrence(['weeklast'])).toBe(true);
  });
  it('is read by the misas.org comparison as week -1', () => {
    expect(weeksOf(['week1', 'weeklast'])).toEqual([1, -1]);
  });
});

describe('summer / winter', () => {
  it('only fires in its months', () => {
    expect(iso(expandRRule(['su', 'summer'], '', week(2027, 7, 5)))).toEqual(['2027-07-11']);
    expect(iso(expandRRule(['su', 'summer'], '', week(2027, 1, 4)))).toEqual([]);
    expect(iso(expandRRule(['su', 'winter'], '', week(2027, 1, 4)))).toEqual(['2027-01-10']);
    expect(iso(expandRRule(['su', 'winter'], '', week(2027, 8, 2)))).toEqual([]);
    expect(iso(expandRRule(['su', 'summer', 'winter'], '', week(2027, 1, 4)))).toEqual(['2027-01-10']);
  });
  it('is shown in the badge', () => {
    expect(recurrenceLabel(['su', 'summer'])).toBe('Verano D');
    expect(recurrenceLabel(['su', 'winter'])).toBe('Invierno D');
  });
});
