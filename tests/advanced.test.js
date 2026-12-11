import { describe, it, expect } from 'vitest';
import { isCollapsedAdvanced } from '../docs/.vitepress/theme/lib/advanced.js';

describe('isCollapsedAdvanced', () => {
  const radius = { name: 'radius', type: 'slider', default: 1, advanced: true };

  it('collapses unset and default values', () => {
    expect(isCollapsedAdvanced(radius, {})).toBe(true);
    expect(isCollapsedAdvanced(radius, { radius: 1 })).toBe(true);
  });

  it('shows customised values and non-advanced fields', () => {
    expect(isCollapsedAdvanced(radius, { radius: 2 })).toBe(false);
    expect(isCollapsedAdvanced({ name: 'title', type: 'string' }, {})).toBe(false);
  });
});
