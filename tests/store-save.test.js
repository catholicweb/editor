// Save pipeline in lib/store.js: serialised saves, edits typed while a request is
// in flight, stale responses, and id-backfill reconciliation after adoption.
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

vi.mock('../docs/.vitepress/theme/lib/api.js', () => ({
  patchFile: vi.fn(),
  putFile: vi.fn(),
  getFileText: vi.fn(),
  whoami: vi.fn(),
}));

import * as api from '../docs/.vitepress/theme/lib/api.js';
import { state, saveCurrent, isDirty } from '../docs/.vitepress/theme/lib/store.js';

const clone = (x) => JSON.parse(JSON.stringify(x));
const deferred = () => {
  let resolve, reject;
  const promise = new Promise((res, rej) => ((resolve = res), (reject = rej)));
  return { promise, resolve, reject };
};
const flush = () => new Promise((r) => setImmediate(r)); // real setImmediate: only setTimeout is faked

const FIELDS = [
  { name: 'title', type: 'text' },
  {
    name: 'items',
    type: 'object',
    list: true,
    fields: [
      { name: 'id', type: 'uuid', hidden: true },
      { name: 't', type: 'text' },
    ],
  },
];

function boot(config, { fullPutDone = true } = {}) {
  state.apiBase = 'http://api.test';
  state.slug = 's';
  state.editorToken = 'tok';
  state.configToken = 'config.json';
  state.error = '';
  state.status = '';
  state.fileIndex = [{ tabPath: 'page', fields: FIELDS }];
  state.currentEntry = state.fileIndex[0];
  state.config = clone(config);
  state.baselineConfig = clone(config);
  state.savedText = JSON.stringify(state.config, null, 2) + '\n';
  state.fullPutDone = fullPutDone;
}

beforeEach(() => {
  // the 60 s autosave timer must never fire during a test
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  vi.clearAllMocks();
});
afterEach(() => {
  vi.clearAllTimers();
  vi.useRealTimers();
});

const base = () => ({ page: { title: 'A', items: [{ id: 'i1', t: 'one' }] } });

describe('edits typed while a PATCH is in flight', () => {
  it('survive the response, stay dirty, and go out with the next save', async () => {
    boot(base());
    const d = deferred();
    api.patchFile.mockReturnValueOnce(d.promise);

    state.config.page.title = 'B';
    const saving = saveCurrent();
    await flush();
    expect(api.patchFile).toHaveBeenCalledTimes(1);

    state.config.page.title = 'B2 (typed during the request)'; // user keeps typing
    d.resolve({ ok: true, data: { page: { title: 'B', items: [{ id: 'i1', t: 'one' }] } }, skipped: 0 });
    await saving;

    expect(state.config.page.title).toBe('B2 (typed during the request)');
    expect(state.baselineConfig.page.title).toBe('B'); // baseline = what the server has
    expect(isDirty.value).toBe(true);

    api.patchFile.mockResolvedValueOnce({
      ok: true,
      data: { page: { title: 'B2 (typed during the request)', items: [{ id: 'i1', t: 'one' }] } },
      skipped: 0,
    });
    await saveCurrent();
    const ops = api.patchFile.mock.calls[1][3];
    expect(ops).toEqual([{ op: 'set', path: ['page', 'title'], value: 'B2 (typed during the request)' }]);
    expect(isDirty.value).toBe(false);
  });

  it("keeps other editors' changes from the response AND the local edits", async () => {
    boot(base());
    const d = deferred();
    api.patchFile.mockReturnValueOnce(d.promise);
    state.config.page.title = 'B';
    const saving = saveCurrent();
    await flush();
    state.config.page.items[0].t = 'typed meanwhile';
    d.resolve({
      ok: true,
      data: { page: { title: 'B', items: [{ id: 'i1', t: 'one' }, { id: 'i2', t: 'by someone else' }] } },
      skipped: 0,
    });
    await saving;
    expect(state.config.page.items).toEqual([
      { id: 'i1', t: 'typed meanwhile' },
      { id: 'i2', t: 'by someone else' },
    ]);
  });

  it('a whole-config PUT does not mark edits typed during it as saved', async () => {
    boot(base(), { fullPutDone: false });
    const d = deferred();
    api.putFile.mockReturnValueOnce(d.promise);
    const saving = saveCurrent();
    await flush();
    state.config.page.title = 'typed during PUT';
    d.resolve({ ok: true });
    await saving;
    expect(state.fullPutDone).toBe(true);
    expect(isDirty.value).toBe(true);
    expect(state.baselineConfig.page.title).toBe('A');
  });
});

describe('saves are serialised', () => {
  it('a second save waits for the first and then diffs against the advanced baseline', async () => {
    boot(base());
    const d = deferred();
    api.patchFile.mockReturnValueOnce(d.promise);
    state.config.page.title = 'B';
    const first = saveCurrent();
    const second = saveCurrent(); // e.g. autosave firing / manual click while the first is in flight
    await flush();
    expect(api.patchFile).toHaveBeenCalledTimes(1);
    d.resolve({ ok: true, data: { page: { title: 'B', items: [{ id: 'i1', t: 'one' }] } }, skipped: 0 });
    await Promise.all([first, second]);
    expect(api.patchFile).toHaveBeenCalledTimes(1); // nothing left to send: no duplicate request
    expect(isDirty.value).toBe(false);
  });

  it('a failed save does not wedge the queue', async () => {
    boot(base());
    api.patchFile.mockRejectedValueOnce(new Error('network down'));
    state.config.page.title = 'B';
    await expect(saveCurrent()).rejects.toThrow('network down');
    api.patchFile.mockResolvedValueOnce({ ok: true, data: { page: { title: 'B', items: [{ id: 'i1', t: 'one' }] } }, skipped: 0 });
    await expect(saveCurrent()).resolves.toBeUndefined();
    expect(api.patchFile).toHaveBeenCalledTimes(2);
    expect(state.saving).toBe(false);
  });

  it('the keepalive flush bypasses the queue', async () => {
    boot(base());
    const d = deferred();
    api.patchFile.mockReturnValueOnce(d.promise);
    state.config.page.title = 'B';
    const first = saveCurrent();
    await flush();
    api.patchFile.mockResolvedValueOnce({ ok: true, data: { page: { title: 'B', items: [{ id: 'i1', t: 'one' }] } }, skipped: 0 });
    const flushed = saveCurrent({ keepalive: true });
    await flush();
    expect(api.patchFile).toHaveBeenCalledTimes(2); // sent immediately, not queued behind the first
    expect(api.patchFile.mock.calls[1][4]).toEqual({ keepalive: true });
    d.resolve({ ok: true, data: { page: { title: 'B', items: [{ id: 'i1', t: 'one' }] } }, skipped: 0 });
    await Promise.all([first, flushed]);
  });

  it('a slow OLDER response never rolls the editor back over a newer adoption', async () => {
    boot(base());
    const older = deferred();
    api.patchFile.mockReturnValueOnce(older.promise);
    state.config.page.title = 'B';
    const first = saveCurrent();
    await flush();

    state.config.page.title = 'C';
    api.patchFile.mockResolvedValueOnce({ ok: true, data: { page: { title: 'C', items: [{ id: 'i1', t: 'one' }] } }, skipped: 0 });
    await saveCurrent({ keepalive: true }); // newer save finishes first
    expect(state.config.page.title).toBe('C');

    older.resolve({ ok: true, data: { page: { title: 'B', items: [{ id: 'i1', t: 'one' }] } }, skipped: 0 });
    await first;
    expect(state.config.page.title).toBe('C'); // not reverted to 'B'
    expect(state.baselineConfig.page.title).toBe('C');
  });
});

describe('id backfill after adopting a server copy', () => {
  const idless = () => ({ page: { title: 'B', items: [{ t: 'legacy item without id' }] } });

  it('PUTs the canonical (id-carrying) baseline so later {id} ops resolve', async () => {
    boot(base());
    state.config.page.title = 'B';
    api.patchFile.mockResolvedValueOnce({ ok: true, data: idless(), skipped: 0 });
    api.putFile.mockResolvedValueOnce({ ok: true });
    await saveCurrent();

    expect(api.putFile).toHaveBeenCalledTimes(1);
    const body = JSON.parse(api.putFile.mock.calls[0][4]);
    expect(typeof body.page.items[0].id).toBe('string');
    expect(body.page.items[0].id.length).toBeGreaterThan(0);
    expect(state.fullPutDone).toBe(true);
    // the id the server now has is the id the editor holds
    expect(state.config.page.items[0].id).toBe(body.page.items[0].id);
    expect(isDirty.value).toBe(false);
  });

  it('falls back to fullPutDone=false (next save retries) when the PUT fails', async () => {
    boot(base());
    state.config.page.title = 'B';
    api.patchFile.mockResolvedValueOnce({ ok: true, data: idless(), skipped: 0 });
    api.putFile.mockRejectedValueOnce(new Error('boom'));
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    await saveCurrent();
    warn.mockRestore();
    expect(state.fullPutDone).toBe(false);
    expect(state.error).toBe(''); // non-fatal
  });

  it('does not PUT when the adopted copy already carries its ids', async () => {
    boot(base());
    state.config.page.title = 'B';
    api.patchFile.mockResolvedValueOnce({ ok: true, data: { page: { title: 'B', items: [{ id: 'i1', t: 'one' }] } }, skipped: 0 });
    await saveCurrent();
    expect(api.putFile).not.toHaveBeenCalled();
    expect(state.fullPutDone).toBe(true);
  });

  it('the keepalive flush never ships a whole-config PUT', async () => {
    boot(base());
    state.config.page.title = 'B';
    api.patchFile.mockResolvedValueOnce({ ok: true, data: idless(), skipped: 0 });
    await saveCurrent({ keepalive: true });
    expect(api.putFile).not.toHaveBeenCalled();
    expect(state.fullPutDone).toBe(false);
  });
});

describe('unchanged behaviour', () => {
  it('surfaces skipped ops as a warning status', async () => {
    boot(base());
    state.config.page.title = 'B';
    api.patchFile.mockResolvedValueOnce({ ok: true, data: { page: { title: 'B', items: [{ id: 'i1', t: 'one' }] } }, skipped: 2 });
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    await saveCurrent();
    warn.mockRestore();
    expect(state.status).toMatch(/Guardado con avisos: 2/);
  });

  it('makes no request when nothing changed', async () => {
    boot(base());
    await saveCurrent();
    expect(api.patchFile).not.toHaveBeenCalled();
    expect(api.putFile).not.toHaveBeenCalled();
    expect(state.status).toBe('Guardado.');
  });
});
