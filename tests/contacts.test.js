import { describe, it, expect } from 'vitest';
import { contactsOf, misasContactDiffs, network, web } from '../docs/.vitepress/theme/lib/contacts.js';

describe('contactsOf', () => {
  it('reads two phones in one entry', () => {
    expect(contactsOf({ social: ['948 12 34 56 / 600 11 22 33'] }).phones).toEqual(['948 12 34 56', '600 11 22 33']);
  });
  it('ignores a label before the value', () => {
    const c = contactsOf({ social: ['Email: a@b.es', 'Teléfono: 948 123 456'] });
    expect(c.emails).toEqual(['a@b.es']);
    expect(c.phones).toEqual(['948 123 456']);
  });
  it('knows short social links are not websites', () => {
    const c = contactsOf({ social: ['https://youtu.be/abc', 'fb.com/x', 'https://x.com/p', 'parroquia.es'] });
    expect(c.social).toHaveLength(3);
    expect(c.webs).toEqual(['parroquia.es']);
  });
});

describe('networks', () => {
  it('names the network by host only', () => {
    expect(network('https://www.youtube.com/@a')).toBe('youtube');
    expect(network('https://parroquia.es/facebook')).toBe('');
  });
  it('treats x.com and twitter.com as the same', () => {
    expect(web('https://x.com/p')).toBe(web('https://twitter.com/p'));
    expect(misasContactDiffs({}, { twitter: 'https://twitter.com/p' }, '', { social: ['https://x.com/p'] })).toEqual([]);
  });
});
