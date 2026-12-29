import { describe, it, expect } from 'vitest';
import { kindOf, currentValue, applyValue } from '../docs/.vitepress/theme/lib/place-fields.js';

describe('kindOf', () => {
  it.each([
    ['948 12 34 56', 'phone'],
    ['Tel: 948 12 34 56', 'phone'],
    ['a@b.es', 'email'],
    ['https://parroquia.es', 'web'],
    ['https://www.facebook.com/a', 'facebook'],
    ['instagram.com/a', 'instagram'],
    ['hola', ''],
  ])('%s -> %s', (entry, kind) => expect(kindOf(entry)).toBe(kind));
});

describe('place fields', () => {
  it('the name row is the full name', () => {
    const place = { name: 'Galar' };
    applyValue(place, 'name', ' Parroquia de San Pedro ');
    expect(place).toEqual({ name: 'Galar', fullName: 'Parroquia de San Pedro' });
    expect(currentValue(place, 'name')).toBe('Parroquia de San Pedro');
    applyValue(place, 'name', '');
    expect(place).toEqual({ name: 'Galar' });
  });
  it('address and geo are written as they are', () => {
    const place = {};
    applyValue(place, 'address', 'C. Mayor 1');
    applyValue(place, 'geo', '42.76, -1.65');
    expect(place).toEqual({ address: 'C. Mayor 1', geo: '42.76, -1.65' });
  });
  it('changes one kind of contact and keeps the others', () => {
    const place = { social: ['948 12 34 56', 'a@b.es', 'facebook.com/a'] };
    applyValue(place, 'phone', '600 11 22 33');
    expect(place.social).toEqual(['a@b.es', 'facebook.com/a', '600 11 22 33']);
    expect(currentValue(place, 'phone')).toBe('600 11 22 33');
    expect(currentValue(place, 'email')).toBe('a@b.es');
  });
  it('several phones or emails at once become several entries', () => {
    const place = { social: [] };
    applyValue(place, 'phone', '948 12 34 56, 600 11 22 33');
    applyValue(place, 'email', 'a@b.es; c@d.es');
    expect(place.social).toEqual(['948 12 34 56', '600 11 22 33', 'a@b.es', 'c@d.es']);
  });
  it('an empty value removes that contact, and creates nothing when there was none', () => {
    const place = { social: ['948 12 34 56', 'a@b.es'] };
    applyValue(place, 'phone', '');
    expect(place.social).toEqual(['a@b.es']);
    const bare = {};
    applyValue(bare, 'email', '');
    expect(bare).toEqual({});
  });
});
