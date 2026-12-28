// @vitest-environment jsdom
import { describe, it, expect } from 'vitest';
import { rejectMatch, isRejected } from '../docs/.vitepress/theme/lib/rejected.js';

describe('rejected matches', () => {
  it('remembers one per site and place', () => {
    rejectMatch('google', 'slug', 'p1', 'abc');
    expect(isRejected('google', 'slug', 'p1', 'abc')).toBe(true);
    expect(isRejected('google', 'slug', 'p1', 'other')).toBe(false);
    expect(isRejected('misas', 'slug', 'p1', 'abc')).toBe(false);
  });
});
