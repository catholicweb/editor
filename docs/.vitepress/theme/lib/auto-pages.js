// Pages the site generates from places, event groups and events. Mirrors the rules
// of web-template (createFiles.js, eventPages.js, calendar-core.js).
import { reactive } from 'vue';

// Item the user asked to open from the list; consumed by the editor that owns it.
export const openRequest = reactive({ kind: null, id: null });

// Old editable template pages: web-template no longer emits them (isTemplatePage
// in utils.js), so they can be deleted even though they are marked `protected`.
export const isLegacyTemplate = (item) => /^Plantilla (templos|pueblos|eventos)$/.test(item?.protected ?? '');
export const canDelete = (item) => !item?.protected || isLegacyTemplate(item);

const list = (v) => (Array.isArray(v) ? v.filter(Boolean) : []);

function isPast(date, today) {
  const dates = (Array.isArray(date) ? date : [date]).filter(Boolean);
  return dates.length > 0 && dates.every((d) => String(d) < today);
}

export function autoPages(config, today = new Date().toLocaleDateString('sv')) {
  const types = list(config?.['event-types']?.list);
  const byId = new Map(types.map((t) => [t.id, t]));

  const places = list(config?.info?.places)
    .filter((p) => p.name && p.createPage !== false)
    .map((p) => ({ id: p.id, title: p.name }));

  const groups = types
    .filter((t) => (t.pageMode ? t.pageMode === 'type' : t.createPage === true))
    .map((t) => ({ id: t.id, title: t.label || t.defaults?.title || t.id }));

  const seen = new Set();
  const events = [];
  for (const e of list(config?.calendar?.events?.list)) {
    const type = byId.get(e.type);
    const wanted = typeof e.createPage === 'boolean'
      ? e.createPage
      : type?.defaults?.createPage ?? type?.pageMode === 'event';
    const title = e.title || type?.defaults?.title;
    const repeats = list(e.rrule?.length ? e.rrule : type?.defaults?.rrule).some((r) => r !== 'never');
    const date = e.date?.length ? e.date : type?.defaults?.date;
    if (!wanted || !title || seen.has(title.toLowerCase()) || (!repeats && isPast(date, today))) continue;
    seen.add(title.toLowerCase());
    events.push({ id: e.id, title });
  }

  return [
    { kind: 'place', label: 'Lugares', items: places },
    { kind: 'type', label: 'Grupos', items: groups },
    { kind: 'event', label: 'Eventos', items: events },
  ];
}
