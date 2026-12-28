import { describe, it, expect } from 'vitest';
import { parseMisasLink, parseMapsLink } from '../docs/.vitepress/theme/lib/map-links.js';
import { differs } from '../docs/.vitepress/theme/lib/contacts.js';

describe('pasted links', () => {
  it('reads misas.org links', () => {
    expect(parseMisasLink('https://misas.org/p/san-nicolas-pamplona?x=1')).toBe('san-nicolas-pamplona');
    expect(parseMisasLink('misas.org/p/san-nicolas-pamplona/')).toBe('san-nicolas-pamplona');
    expect(parseMisasLink('https://example.com/p/a-b')).toBe('');
  });

  it('reads Google Maps links', () => {
    expect(parseMapsLink('https://www.google.com/maps/search/?api=1&query=x&query_place_id=ChIJabcdefghij')).toEqual({ id: 'ChIJabcdefghij' });
    expect(parseMapsLink('https://www.google.es/maps/place/San+Nicol%C3%A1s/@42.8,-1.6,17z/data=!8m2!3d42.8169!4d-1.6459'))
      .toEqual({ name: 'San Nicolás', at: { lat: 42.8169, lon: -1.6459 } });
    expect(parseMapsLink('San Nicolás\nhttps://maps.app.goo.gl/AbC123')).toEqual({ short: 'https://maps.app.goo.gl/AbC123' });
    expect(parseMapsLink('https://google.example.com/maps/place/x')).toBeNull();
  });
});

describe('differs', () => {
  const same = (v) => v;
  it('accepts the general contacts, and reports them missing only for a single place', () => {
    expect(differs('1', [], ['1'], true, same)).toBe(false);
    expect(differs('', [], ['1'], false, same)).toBe(false);
    expect(differs('', [], ['1'], true, same)).toBe(true);
    expect(differs('2', [], [], false, same)).toBe(true);
  });
});
