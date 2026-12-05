import { describe, it, expect } from 'vitest';
import { planUndo, describeChanges, labelPath } from '../docs/.vitepress/theme/lib/undo.js';
import { applyPatch } from '../docs/.vitepress/theme/lib/patch.js';

const clone = (x) => JSON.parse(JSON.stringify(x));
const undo = (prev, ver, current) => {
  const plan = planUndo(prev, ver, current);
  const r = applyPatch(clone(current), plan.ops);
  return { ...plan, data: r.data, skipped: r.skipped };
};
const L = (...ids) => ids.map((id) => ({ id, t: id }));

describe('planUndo: scalar fields', () => {
  it('reverts a change that nothing touched afterwards', () => {
    const prev = { a: { title: 'old', n: 1 } };
    const ver = { a: { title: 'new', n: 1 } };
    const r = undo(prev, ver, ver);
    expect(r.data).toEqual(prev);
    expect(r.conflicts).toEqual([]);
    expect(r.skipped).toBe(0);
  });

  it('keeps later edits: only reverts what is still as the version left it', () => {
    const prev = { a: { title: 'old', sub: 'x' } };
    const ver = { a: { title: 'new', sub: 'y' } };
    const current = { a: { title: 'new', sub: 'edited later', extra: 1 } }; // sub changed again
    const r = undo(prev, ver, current);
    expect(r.data).toEqual({ a: { title: 'old', sub: 'edited later', extra: 1 } });
    expect(r.conflicts).toHaveLength(1);
    expect(r.conflicts[0]).toMatchObject({ reason: 'modified', label: 'a › sub' });
  });

  it('is a no-op (alreadyDone) when it was already undone', () => {
    const prev = { a: 'old' };
    const ver = { a: 'new' };
    const r = undo(prev, ver, prev);
    expect(r.ops).toEqual([]);
    expect(r.alreadyDone).toHaveLength(1);
  });

  it('removes a field the version added, and re-adds one it removed', () => {
    expect(undo({ a: 1 }, { a: 1, b: 2 }, { a: 1, b: 2 }).data).toEqual({ a: 1 });
    expect(undo({ a: 1, b: 2 }, { a: 1 }, { a: 1 }).data).toEqual({ a: 1, b: 2 });
  });

  it('restores an object that the version replaced with null', () => {
    const prev = { a: { x: 1, y: 2 } };
    const ver = { a: null };
    expect(undo(prev, ver, ver).data).toEqual(prev);
  });
});

describe('planUndo: keyed lists', () => {
  it('removes an item the version added; keeps it if it was edited afterwards', () => {
    const prev = { l: L('a', 'b') };
    const ver = { l: L('a', 'b', 'c') };
    expect(undo(prev, ver, ver).data).toEqual(prev);

    const edited = { l: [...L('a', 'b'), { id: 'c', t: 'edited later' }] };
    const r = undo(prev, ver, edited);
    expect(r.data).toEqual(edited); // user's later work wins
    expect(r.conflicts).toHaveLength(1);
  });

  it('re-adds a deleted item next to its old neighbours, even if the list changed since', () => {
    const prev = { l: L('a', 'b', 'c', 'd') };
    const ver = { l: L('a', 'c', 'd') }; // b deleted
    const current = { l: L('x', 'a', 'c', 'y', 'd') }; // others added x, y later
    const r = undo(prev, ver, current);
    expect(r.data.l.map((i) => i.id)).toEqual(['x', 'a', 'b', 'c', 'y', 'd']);
    expect(r.data.l[2]).toEqual({ id: 'b', t: 'b' });
  });

  it('re-adds at the start / end when there are no surviving neighbours', () => {
    expect(undo({ l: L('a', 'b') }, { l: L('b') }, { l: L('b') }).data.l.map((i) => i.id)).toEqual(['a', 'b']);
    expect(undo({ l: L('a', 'b') }, { l: L('a') }, { l: L('a') }).data.l.map((i) => i.id)).toEqual(['a', 'b']);
    expect(undo({ l: L('a') }, { l: [] }, { l: [] }).data.l).toEqual(L('a'));
  });

  it('undoes a reorder without displacing items added later', () => {
    const prev = { l: L('a', 'b', 'c') };
    const ver = { l: L('c', 'a', 'b') };
    expect(undo(prev, ver, ver).data).toEqual(prev);
    const current = { l: L('c', 'x', 'a', 'b') }; // x added after the reorder
    expect(undo(prev, ver, current).data.l.map((i) => i.id)).toEqual(['a', 'x', 'b', 'c']);
  });

  it('refuses to undo a reorder when the order was changed again since', () => {
    const prev = { l: L('a', 'b', 'c') };
    const ver = { l: L('c', 'a', 'b') };
    const current = { l: L('b', 'c', 'a') };
    const r = undo(prev, ver, current);
    expect(r.data).toEqual(current);
    expect(r.conflicts).toHaveLength(1);
  });

  it('reverts a nested field edit inside an item that moved', () => {
    const prev = { l: [{ id: 'a', t: 'old' }, { id: 'b', t: 'b' }] };
    const ver = { l: [{ id: 'a', t: 'new' }, { id: 'b', t: 'b' }] };
    const current = { l: [{ id: 'b', t: 'b' }, { id: 'a', t: 'new' }] };
    expect(undo(prev, ver, current).data.l).toEqual([{ id: 'b', t: 'b' }, { id: 'a', t: 'old' }]);
  });

  it('reports a conflict (not a crash) when the item was deleted since', () => {
    const prev = { l: [{ id: 'a', t: 'old' }, { id: 'b', t: 'b' }] };
    const ver = { l: [{ id: 'a', t: 'new' }, { id: 'b', t: 'b' }] };
    const current = { l: [{ id: 'b', t: 'b' }] };
    const r = undo(prev, ver, current);
    expect(r.data).toEqual(current);
    expect(r.conflicts[0]).toMatchObject({ reason: 'deleted' });
  });
});

describe('planUndo: property check', () => {
  it('with nothing changed since the version, undo gives back exactly the previous version', () => {
    let seed = 7;
    const rand = () => {
      seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
      let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    const shuffle = (a) => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
    const pool = ['a', 'b', 'c', 'd', 'e', 'f'];
    const make = (ids) => ({ title: 't' + Math.floor(rand() * 3), l: ids.map((id) => ({ id, v: Math.floor(rand() * 3) })) });
    const sub = () => shuffle(pool.filter(() => rand() < 0.6));
    for (let n = 0; n < 400; n++) {
      const prev = make(sub());
      const ver = make(shuffle([...prev.l.map((i) => i.id).filter(() => rand() < 0.7), ...pool.filter((id) => !prev.l.some((i) => i.id === id) && rand() < 0.4)]));
      const r = undo(prev, ver, ver);
      expect(r.data, `iteration ${n}`).toEqual(prev);
      expect(r.conflicts).toEqual([]);
    }
  });
});

describe('describeChanges / labels', () => {
  it('describes what a version changed in readable form', () => {
    const prev = { page: { title: 'Hola', l: L('a', 'b') } };
    const ver = { page: { title: 'Adiós', l: [...L('a'), { id: 'c', t: 'nuevo' }] } };
    const ch = describeChanges(prev, ver);
    expect(ch).toContainEqual({ kind: 'change', label: 'page › title', before: 'Hola', after: 'Adiós' });
    expect(ch.some((c) => c.kind === 'remove' && c.label === 'page › l › #2')).toBe(true);
    expect(ch.some((c) => c.kind === 'add' && c.label === 'page › l › nuevo elemento')).toBe(true);
  });

  it('labels id segments by position and truncates long values', () => {
    expect(labelPath(['l', { id: 'b' }, 't'], { l: L('a', 'b') })).toBe('l › #2 › t');
    const ch = describeChanges({ a: 'x' }, { a: 'y'.repeat(300) });
    expect(ch[0].after.length).toBeLessThanOrEqual(90);
  });
});
