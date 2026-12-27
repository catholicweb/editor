// Staying signed in: only the server saying so ends a session.
import { describe, it, expect, beforeEach, vi } from 'vitest';

vi.mock('../docs/.vitepress/theme/lib/api.js', () => ({
  exchangeLoginCode: vi.fn(),
  whoami: vi.fn(),
  getFileText: vi.fn(),
  listFiles: vi.fn(),
}));

import * as api from '../docs/.vitepress/theme/lib/api.js';
import { state, redeemLoginCode, loadSavedSession } from '../docs/.vitepress/theme/lib/store.js';

const redeem = () =>
  redeemLoginCode({ apiBase: 'http://api.test', dataBase: 'http://data.test', schemaUrl: '/s', email: 'a@x.es', code: '123456' });

beforeEach(() => {
  const items = new Map();
  vi.stubGlobal('localStorage', {
    getItem: (k) => items.get(k) ?? null,
    setItem: (k, v) => items.set(k, String(v)),
    removeItem: (k) => items.delete(k),
  });
  vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, text: async () => '' })));
  state.slug = '';
  state.schema = null;
  state.loadFailed = false;
  api.exchangeLoginCode.mockResolvedValue({ token: 't1', slug: 's', email: 'a@x.es', slugs: ['s'] });
  api.listFiles.mockResolvedValue({ files: [] });
  api.getFileText.mockRejectedValue(new TypeError('Failed to fetch'));
});

describe('a failed load', () => {
  it('keeps the new session when the connection drops', async () => {
    api.whoami.mockRejectedValue(new TypeError('Failed to fetch'));
    await expect(redeem()).rejects.toThrow();
    expect(loadSavedSession().editorToken).toBe('t1');
    expect(state.loadFailed).toBe(true);
  });

  it('forgets it when the server says it is not valid', async () => {
    api.whoami.mockRejectedValue(Object.assign(new Error('no'), { status: 403 }));
    await expect(redeem()).rejects.toThrow('caducado');
    expect(loadSavedSession()).toBe(null);
    expect(state.loadFailed).toBe(false);
  });
});
