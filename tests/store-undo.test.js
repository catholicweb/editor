// undoChange in lib/store.js: applied as a PENDING change on the live config.
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

vi.mock('../docs/.vitepress/theme/lib/api.js', () => ({
  patchFile: vi.fn(),
  putFile: vi.fn(),
  getFileText: vi.fn(),
  whoami: vi.fn(),
}));

import * as api from '../docs/.vitepress/theme/lib/api.js';
import { state, undoChange, isDirty } from '../docs/.vitepress/theme/lib/store.js';

const clone = (x) => JSON.parse(JSON.stringify(x));

function boot(config) {
  state.apiBase = 'http://api.test';
  state.slug = 's';
  state.editorToken = 'tok';
  state.configToken = 'config.json';
  state.error = '';
  state.status = '';
  state.fileIndex = [{ tabPath: 'page', fields: [] }];
  state.currentEntry = state.fileIndex[0];
  state.config = clone(config);
  state.baselineConfig = clone(config);
  state.savedText = JSON.stringify(state.config, null, 2) + '\n';
  state.fullPutDone = true;
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  vi.clearAllMocks();
});
afterEach(() => {
  vi.clearAllTimers();
  vi.useRealTimers();
});

describe('undoChange', () => {
  const prev = { page: { title: 'old', sub: 'x', l: [{ id: 'a' }, { id: 'b' }] } };
  const ver = { page: { title: 'new', sub: 'y', l: [{ id: 'a' }, { id: 'b' }, { id: 'c' }] } };

  it('reverts the change on the live config, keeps later edits, and stays pending (nothing is saved)', async () => {
    boot({ page: { title: 'new', sub: 'edited later', l: [{ id: 'a' }, { id: 'b' }, { id: 'c' }, { id: 'd' }] } });
    const plan = await undoChange(prev, ver);

    expect(state.config.page.title).toBe('old'); // reverted
    expect(state.config.page.sub).toBe('edited later'); // changed again later: kept
    expect(state.config.page.l.map((i) => i.id)).toEqual(['a', 'b', 'd']); // c removed, later d kept
    expect(plan.conflicts).toHaveLength(1);
    expect(state.status).toMatch(/Cambio deshecho.*1 parte/);
    expect(isDirty.value).toBe(true); // pending: the user reviews and saves
    expect(api.patchFile).not.toHaveBeenCalled();
    expect(api.putFile).not.toHaveBeenCalled();
  });

  it('is a no-op (and says so) when it was already undone', async () => {
    boot(prev);
    const plan = await undoChange(prev, ver);
    expect(plan.ops).toEqual([]);
    expect(state.config).toEqual(prev);
    expect(state.status).toMatch(/ya estaba deshecho/);
    expect(isDirty.value).toBe(false);
  });

  it('reports when nothing can be undone because everything was changed again', async () => {
    boot({ page: { title: 'rewritten', sub: 'rewritten', l: [{ id: 'a' }, { id: 'b' }] } });
    const plan = await undoChange({ page: { title: 'old', sub: 'x', l: [{ id: 'a' }, { id: 'b' }] } }, { page: { title: 'new', sub: 'y', l: [{ id: 'a' }, { id: 'b' }] } });
    expect(plan.ops).toEqual([]);
    expect(plan.conflicts).toHaveLength(2);
    expect(state.status).toMatch(/No se pudo deshacer/);
  });
});
