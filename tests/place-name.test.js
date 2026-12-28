import { describe, it, expect } from 'vitest';
import { cleanPlaceName, matchesQuery } from '../docs/.vitepress/theme/lib/place-name.js';

describe('cleanPlaceName', () => {
  it.each([
    ['Iglesia de San Pedro', 'San Pedro'],
    ['Parroquia de Galar', 'Galar'],
    ['Iglesia Parroquial de Santa María', 'Santa María'],
    ['Parroquia del Salvador', 'Salvador'],
    ['Santa María de Eunate', 'Santa María de Eunate'],
    ['Iglesia', 'Iglesia'],
  ])('%s -> %s', (from, to) => expect(cleanPlaceName(from)).toBe(to));
});

describe('matchesQuery', () => {
  it('does not require the generic words', () => {
    expect(matchesQuery('Parroquia Galar', 'San Pedro, Galar')).toBe(true);
    expect(matchesQuery('iglesia Esparza', 'San Pedro, Galar')).toBe(false);
  });
});
