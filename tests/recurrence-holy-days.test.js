import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import yaml from 'js-yaml';
import { expandRRule, expandAllEvents, recurrenceLabel, holyDayLists } from '../docs/.vitepress/theme/lib/calendar.js';

const iso = (ds) => ds.map((d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`);
const week = (y, m, d) => new Date(y, m - 1, d);
// 2027-08-15 (a Sunday) is in the week that starts on Monday 2027-08-09
const holy = holyDayLists(['2027-08-15', '2027-08-11', '15/08/2028', '2027-02-30', '']);

describe('pages.yml holy-day chips', () => {
  const doc = yaml.load(fs.readFileSync('docs/public/_pages.yml', 'utf8'));
  const text = fs.readFileSync('docs/public/_pages.yml', 'utf8');
  it('offers fe and ve next to the weekdays', () => {
    expect(text).toContain('{ value: "fe", label: "Festivos" }');
    expect(text).toContain('{ value: "ve", label: "Vísperas de festivo" }');
  });
  it('has the list of holy days in the Eventos tab, as several dates', () => {
    const tab = doc.content.find((t) => t.name === 'calendar');
    const field = tab.fields.find((f) => f.name === 'holydays');
    expect(field).toMatchObject({ type: 'date', options: { multiple: true } });
  });
});

describe('holyDayLists', () => {
  it('keeps real dates only, and adds the eve of each', () => {
    expect([...holy.days].sort()).toEqual(['2027-08-11', '2027-08-15', '2028-08-15']);
    expect([...holy.eves].sort()).toEqual(['2027-08-10', '2027-08-14', '2028-08-14']);
  });
  it('no list is empty', () => {
    expect(holyDayLists(undefined).days.size).toBe(0);
  });
});

describe('fe / ve in the week grid', () => {
  it('fe fires on the holy days of the week, ve on their eves', () => {
    expect(iso(expandRRule(['fe'], '', week(2027, 8, 9), holy))).toEqual(['2027-08-11', '2027-08-15']);
    expect(iso(expandRRule(['ve'], '', week(2027, 8, 9), holy))).toEqual(['2027-08-10', '2027-08-14']);
  });
  it('they add to the weekdays: Sundays and holy days, Saturdays and eves', () => {
    expect(iso(expandRRule(['su', 'fe'], '', week(2027, 8, 9), holy))).toEqual(['2027-08-15', '2027-08-11']);
    expect(iso(expandRRule(['sa', 've'], '', week(2027, 8, 9), holy))).toEqual(['2027-08-14', '2027-08-10']);
  });
  it('a season limits them; without the site list they fire never (ve is no longer Saturday)', () => {
    expect(iso(expandRRule(['fe', 'winter'], '', week(2027, 8, 9), holy))).toEqual([]);
    expect(iso(expandRRule(['fe', 'summer'], '', week(2027, 8, 9), holy))).toEqual(['2027-08-11', '2027-08-15']);
    expect(iso(expandRRule(['ve'], '', week(2027, 8, 9)))).toEqual([]);
  });
  it('expandAllEvents passes the list on', () => {
    const events = [{ type: 'mass', title: 'Misa', times: ['12:00'], rrule: ['fe'] }];
    expect(expandAllEvents(events, week(2027, 8, 9), {}, null, holy).map((o) => o.date)).toEqual(['2027-08-11', '2027-08-15']);
    expect(expandAllEvents(events, week(2027, 8, 9))).toEqual([]);
  });
  it('the badge names them', () => {
    expect(recurrenceLabel(['su', 'fe'])).toContain('Festivos');
    expect(recurrenceLabel(['sa', 've'])).toContain('Vísp');
  });
});
