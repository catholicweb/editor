import { describe, it, expect } from 'vitest';
import { resolveDeepLink, REGISTRATIONS_TAB } from '../docs/.vitepress/theme/lib/deeplink.js';

const index = [
  { contentName: 'info', tabPath: 'info', fields: [{ name: 'title' }] },
  { contentName: 'places', tabPath: 'info', fields: [{ name: 'list' }] },
  { contentName: 'theme', tabPath: 'theme', fields: [] },
];

describe('resolveDeepLink', () => {
  it('no param -> none', () => {
    expect(resolveDeepLink(null, index)).toEqual({ kind: 'none' });
    expect(resolveDeepLink('', index)).toEqual({ kind: 'none' });
  });
  it('the registrations tab resolves like any other tab name', () => {
    expect(resolveDeepLink(REGISTRATIONS_TAB, index)).toEqual({ kind: 'registrations' });
    expect(resolveDeepLink(`${REGISTRATIONS_TAB}.whatever`, index)).toEqual({ kind: 'registrations' });
  });
  it('finds a tab by name', () => {
    expect(resolveDeepLink('theme', index)).toMatchObject({ kind: 'entry', fieldName: null, entry: index[2] });
  });
  it('config key + field prefers the tab that has the field', () => {
    expect(resolveDeepLink('info.list', index)).toMatchObject({ entry: index[1], fieldName: 'list' });
    expect(resolveDeepLink('info.title', index)).toMatchObject({ entry: index[0], fieldName: 'title' });
  });
  it('unknown tab', () => {
    expect(resolveDeepLink('nope', index)).toEqual({ kind: 'unknown', tabName: 'nope' });
  });
});
