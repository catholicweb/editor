// "Undo this change" for the version history.
//
// A version V of config.json has a predecessor P. The change V introduced is
// diff(P -> V). Undoing it is NOT restoring P: that would also throw away every
// edit made after V. Instead we compute the inverse patch diff(V -> P) and apply
// it to the CURRENT config, like `git revert`. A part of the inverse is only
// applied when the current config still has the value V produced there; where
// something changed it again afterwards, it is reported as a conflict and left
// alone (later work always wins over the undo).
//
// Pure functions on plain JSON (no Vue, no network), so they are easy to test.
import { diff, ID_KEY } from './patch.js';

const MISSING = Symbol('missing');
const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const has = (o, k) => Object.prototype.hasOwnProperty.call(o, k);

// Deep, key-order-insensitive equality; MISSING only equals MISSING.
function eq(a, b) {
  if (a === b) return true;
  if (a === MISSING || b === MISSING) return false;
  if (Array.isArray(a)) {
    return Array.isArray(b) && a.length === b.length && a.every((x, i) => eq(x, b[i]));
  }
  if (isObj(a)) {
    if (!isObj(b)) return false;
    const ka = Object.keys(a);
    return ka.length === Object.keys(b).length && ka.every((k) => has(b, k) && eq(a[k], b[k]));
  }
  return false;
}

// Value at a patch path (string keys and { id } segments), or MISSING.
function getAt(root, path) {
  let node = root;
  for (const seg of path) {
    if (isObj(seg)) {
      if (!Array.isArray(node)) return MISSING;
      const hit = node.find((it) => isObj(it) && it[ID_KEY] === seg[ID_KEY]);
      if (hit === undefined) return MISSING;
      node = hit;
    } else {
      if (!isObj(node) || !has(node, seg)) return MISSING;
      node = node[seg];
    }
  }
  return node;
}

const idsOf = (arr) =>
  Array.isArray(arr)
    ? arr.filter(isObj).map((i) => i[ID_KEY]).filter((x) => typeof x === 'string')
    : [];
const sameSeq = (a, b) => a.length === b.length && a.every((x, i) => x === b[i]);

// "pages › 2 › title": id segments become the item's position (1-based) in `doc`.
export function labelPath(path, doc) {
  const out = [];
  let node = doc;
  for (const seg of path) {
    if (isObj(seg)) {
      const idx = Array.isArray(node) ? node.findIndex((it) => isObj(it) && it[ID_KEY] === seg[ID_KEY]) : -1;
      out.push(idx >= 0 ? `#${idx + 1}` : `#${String(seg[ID_KEY]).slice(0, 4)}`);
      node = idx >= 0 ? node[idx] : undefined;
    } else {
      out.push(String(seg));
      node = isObj(node) ? node[seg] : undefined;
    }
  }
  return out.join(' › ');
}

// Short single-line rendering of a value for the diff view.
export function previewValue(v, max = 90) {
  if (v === MISSING || v === undefined) return '';
  let s;
  if (v === null) s = 'null';
  else if (typeof v === 'string') s = v === '' ? '(vacío)' : v;
  else s = typeof v === 'object' ? JSON.stringify(v) : String(v);
  s = s.replace(/\s+/g, ' ');
  return s.length > max ? s.slice(0, max - 1) + '…' : s;
}

function describeOp(op, before, after, labelDoc) {
  const label = labelPath(op.path, labelDoc);
  switch (op.op) {
    case 'set':
      return { kind: before === MISSING ? 'add' : 'change', label, before: previewValue(before), after: previewValue(op.value) };
    case 'remove':
      return { kind: 'remove', label, before: previewValue(before), after: '' };
    case 'listAdd':
      return { kind: 'add', label: `${label} › nuevo elemento`, before: '', after: previewValue(op.value) };
    default:
      return { kind: 'move', label: `${label} › orden`, before: '', after: '' };
  }
}

// What version `ver` changed relative to its predecessor `prev`, ready to display.
export function describeChanges(prev, ver) {
  return diff(prev, ver).map((op) => {
    const before = op.op === 'set' || op.op === 'remove' ? getAt(prev, op.path) : MISSING;
    return describeOp(op, before, undefined, op.op === 'remove' ? prev : ver);
  });
}

// Inverse patch of (prev -> ver), filtered against `current`.
//   ops          patch ops to apply to `current` (in a safe order)
//   conflicts    parts that cannot be undone: changed again later / deleted later
//   alreadyDone  parts that are already back to their old value in `current`
// Everything in conflicts/alreadyDone is already described for display.
export function planUndo(prev, ver, current) {
  const inverse = diff(ver, prev);
  const sets = [];
  const removes = [];
  const adds = [];
  const reorders = [];
  const conflicts = [];
  const alreadyDone = [];
  const lists = new Map(); // keyed lists touched by the inverse, by path

  const note = (bucket, op, reason) => {
    const before = op.op === 'set' || op.op === 'remove' ? getAt(ver, op.path) : MISSING;
    const d = describeOp(op, before, undefined, ver);
    // for the undo view: "now" is what the user would lose / what is there
    bucket.push(reason ? { ...d, reason } : d);
  };
  const track = (path) => {
    const key = JSON.stringify(path);
    if (!lists.has(key)) lists.set(key, { path, added: [], removed: new Set(), reorder: false });
    return lists.get(key);
  };

  for (const op of inverse) {
    if (op.op === 'set' || op.op === 'remove') {
      const atVer = getAt(ver, op.path);
      const atCur = getAt(current, op.path);
      const target = op.op === 'set' ? op.value : MISSING;
      if (eq(atCur, target)) { note(alreadyDone, op); continue; }
      const parentGone = op.path.length > 1 && getAt(current, op.path.slice(0, -1)) === MISSING;
      if (parentGone) { note(conflicts, op, 'deleted'); continue; }
      if (!eq(atCur, atVer)) { note(conflicts, op, 'modified'); continue; }
      if (op.op === 'set') {
        sets.push(op);
      } else {
        removes.push(op);
        const last = op.path[op.path.length - 1];
        if (isObj(last)) track(op.path.slice(0, -1)).removed.add(last[ID_KEY]);
      }
    } else if (op.op === 'listAdd') {
      const arr = getAt(current, op.path);
      if (!Array.isArray(arr)) { note(conflicts, op, 'deleted'); continue; }
      if (arr.some((it) => isObj(it) && it[ID_KEY] === op.id)) { note(alreadyDone, op); continue; }
      track(op.path).added.push(op);
    } else if (op.op === 'listReorder') {
      track(op.path).reorder = true;
    }
  }

  // Keyed lists: compute the final order ourselves (survivors keep the slots
  // they have now; re-added items go back next to their old neighbours), so
  // items added by later edits are never displaced.
  for (const { path, added, removed, reorder } of lists.values()) {
    const curArr = getAt(current, path);
    if (!Array.isArray(curArr)) continue;
    const prevIds = idsOf(getAt(prev, path));
    const verIds = idsOf(getAt(ver, path));
    const order = idsOf(curArr).filter((id) => !removed.has(id));
    let touched = added.length > 0;

    if (reorder) {
      const common = order.filter((id) => prevIds.includes(id) && verIds.includes(id));
      const verCommon = verIds.filter((id) => common.includes(id));
      if (!sameSeq(common, verCommon)) {
        note(conflicts, { op: 'listReorder', path }, 'modified');
      } else {
        const sorted = common.slice().sort((a, b) => prevIds.indexOf(a) - prevIds.indexOf(b));
        const slots = [];
        order.forEach((id, i) => { if (common.includes(id)) slots.push(i); });
        slots.forEach((slot, i) => { order[slot] = sorted[i]; });
        touched = true;
      }
    }

    const byPrevPos = added.slice().sort((a, b) => prevIds.indexOf(a.id) - prevIds.indexOf(b.id));
    for (const op of byPrevPos) {
      const k = prevIds.indexOf(op.id);
      let at = -1;
      for (let j = k - 1; j >= 0 && at === -1; j--) {
        const pos = order.indexOf(prevIds[j]);
        if (pos !== -1) at = pos + 1; // right after its old predecessor
      }
      for (let j = k + 1; j < prevIds.length && at === -1; j++) {
        const pos = order.indexOf(prevIds[j]);
        if (pos !== -1) at = pos; // or right before its old successor
      }
      if (at === -1) at = order.length;
      order.splice(at, 0, op.id);
      adds.push({ ...op, index: order.length }); // append; the reorder below places it
    }
    if (touched) reorders.push({ op: 'listReorder', path, ids: order });
  }

  return { ops: [...removes, ...sets, ...adds, ...reorders], conflicts, alreadyDone };
}
