// Tells the live preview what is being edited, so web-template (previewSource.js) can add
// the sections the build injects into generated pages. Mirrors the kinds handled there.
import { toRaw } from 'vue';

export function previewKind(config, item) {
  const raw = toRaw(item);
  const has = (list) => Array.isArray(list) && list.some((x) => toRaw(x) === raw);
  if (has(config?.info?.places)) return { kind: 'place' };
  const types = config?.['event-types']?.list;
  if (has(types)) return { kind: 'type' };
  const owner = types?.find((t) => t?.defaults && toRaw(t.defaults) === raw);
  if (owner) return { kind: 'type-defaults', typeId: owner.id };
  if (has(config?.calendar?.events?.list)) return { kind: 'event' };
  return { kind: 'page' };
}
