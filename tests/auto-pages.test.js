import { describe, it, expect } from 'vitest';
import { autoPages, canDelete } from '../docs/.vitepress/theme/lib/auto-pages.js';

describe('canDelete', () => {
  it('unlocks only the old template pages', () => {
    expect(canDelete({})).toBe(true);
    expect(canDelete({ protected: 'Portada' })).toBe(false);
    for (const name of ['templos', 'pueblos', 'eventos']) {
      expect(canDelete({ protected: `Plantilla ${name}` })).toBe(true);
    }
  });
});

describe('autoPages', () => {
  it('follows the site rules', () => {
    const config = {
      info: { places: [{ id: 'p', name: 'San Juan' }, { id: 'q', name: 'Salón', createPage: false }] },
      'event-types': { list: [{ id: 't', label: 'Catequesis', createPage: true, defaults: { createPage: true } }] },
      calendar: { events: { list: [
        { id: 'a', type: 't', title: 'Curso' },
        { id: 'b', type: 't', title: 'Pasado', date: ['2020-01-01'] },
        { id: 'c', type: 't', title: 'No', createPage: false },
      ] } },
    };
    expect(autoPages(config, '2026-12-11').map((g) => g.items.map((i) => i.id))).toEqual([['p'], ['t'], ['a']]);
  });
});
