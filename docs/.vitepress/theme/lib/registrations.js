// Pestaña "Inscripciones": cliente de la API de inscripciones y utilidades puras
// (agrupar, CSV, vista de impresión). El contrato de los endpoints es canónico en
// config-api/REGISTRATIONS.md. Los datos personales solo viven en memoria: nada se
// guarda en localStorage.

import { reactive } from 'vue';
import { isPastEvent, mergeTypeDefaults } from './calendar.js';

// Vista activa del panel (la barra lateral lo abre; elegir cualquier otra pestaña lo cierra).
export const regView = reactive({ open: false });

const base = (apiBase) => (apiBase || '').replace(/\/$/, '');
const bearer = (token) => ({ Authorization: `Bearer ${token}` });
const url = (apiBase, slug, path = '') => `${base(apiBase)}/sites/${encodeURIComponent(slug)}/registrations${path}`;

async function fail(res, what) {
  let detail = '';
  try {
    detail = (await res.json())?.error || '';
  } catch {
    /* body not JSON */
  }
  throw new Error(`${what}${detail ? `: ${detail}` : ` (HTTP ${res.status})`}`);
}

// -> { ok, slug, total, waitlisted, people, registrations: [{ id, event, eventLabel, createdAt, updatedAt, name, phone,
// email, people, notes, extra, waitlist }] }. `people` cuenta solo las plazas confirmadas: quien está en lista de
// espera (waitlist: true) no ocupa plaza hasta que se le quite la marca editando su inscripción.
export async function listRegistrations(apiBase, slug, token) {
  const res = await fetch(url(apiBase, slug), { headers: bearer(token), cache: 'no-store' });
  if (!res.ok) await fail(res, 'No se pudieron cargar las inscripciones');
  return res.json();
}

// Enlace para editar una inscripción en nombre del visitante (mismo formulario que el del correo).
// Editar con él no envía ningún correo al visitante. -> string (URL)
export async function getEditLink(apiBase, slug, token, id) {
  const res = await fetch(url(apiBase, slug, `/${encodeURIComponent(id)}/edit-link`), { headers: bearer(token), cache: 'no-store' });
  if (!res.ok) await fail(res, 'No se pudo generar el enlace de edición');
  const { link } = await res.json();
  if (typeof link !== 'string' || !/^https:\/\//.test(link)) throw new Error('No se pudo generar el enlace de edición');
  return link;
}

export async function getSubscription(apiBase, slug, token) {
  const res = await fetch(url(apiBase, slug, '/subscription'), { headers: bearer(token), cache: 'no-store' });
  if (!res.ok) await fail(res, 'No se pudo leer la suscripción');
  return (await res.json()).subscribed === true;
}

export async function setSubscription(apiBase, slug, token, on) {
  const res = await fetch(url(apiBase, slug, '/subscription'), { method: on ? 'PUT' : 'DELETE', headers: bearer(token) });
  if (!res.ok) await fail(res, 'No se pudo cambiar la suscripción');
  return (await res.json()).subscribed === true;
}

// ---- utilidades puras -------------------------------------------------------

// Agrupa por evento. Cada grupo: { key, label, items (plazas confirmadas, por fecha de alta), count, people,
// waiting (lista de espera, por fecha de alta) }. La lista de espera no cuenta en count ni people.
// Los grupos van ordenados por nombre del evento.
export function groupByEvent(items) {
  const map = new Map();
  for (const it of items || []) {
    let g = map.get(it.event);
    if (!g) map.set(it.event, (g = { key: it.event, label: it.eventLabel || it.event, items: [], waiting: [], count: 0, people: 0 }));
    if (it.waitlist) {
      g.waiting.push(it);
      continue;
    }
    g.items.push(it);
    g.count += 1;
    g.people += Number(it.people) || 0;
  }
  const groups = [...map.values()];
  for (const g of groups) {
    g.items.sort((a, b) => a.createdAt - b.createdAt);
    g.waiting.sort((a, b) => a.createdAt - b.createdAt);
  }
  return groups.sort((a, b) => a.label.localeCompare(b.label, 'es'));
}

// Ids de los eventos ya pasados (puntuales con todas sus fechas anteriores a hoy, contando lo heredado de su
// grupo). Lo que no está en la configuración (eventos importados de un calendario o ya borrados) no tiene fechas
// que mirar, así que no se da por pasado.
export function pastEventKeys(config, now = new Date()) {
  const types = config?.['event-types']?.list ?? [];
  const events = config?.calendar?.events?.list ?? [];
  return new Set(events.filter((e) => e?.id && isPastEvent(mergeTypeDefaults(e, types), now)).map((e) => e.id));
}

// Búsqueda simple (sin tildes ni mayúsculas) por nombre, teléfono, email, notas y evento.
const fold = (s) => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
export function matches(item, query) {
  const q = fold(query).trim();
  if (!q) return true;
  return fold([item.name, item.phone, item.email, notesWithExtra(item), item.eventLabel].join(' ')).includes(q);
}

// Límite de personas de una opción: «Talla M;45». Mismo criterio que config-api y web-template.
export function parseOption(line) {
  const s = String(line ?? '').trim();
  const m = s.match(/^(.*\S)\s*;\s*(\d{1,6})$/);
  return m ? { label: m[1].trim(), limit: Number(m[2]) } : { label: s, limit: null };
}

// Un límite cierra el grupo formado por las opciones anteriores que aún no tenían límite más ella misma
// (como un switch/case): «A, B;45, coche;30» = A + B como mucho 45 personas, coche como mucho 30.
// -> [{ values: ['A', 'B'], limit: 45 }, { values: ['coche'], limit: 30 }]
export function optionGroups(options) {
  const groups = [];
  let acc = [];
  for (const o of options) {
    acc.push(o.label);
    if (o.limit !== null) {
      groups.push({ values: acc, limit: o.limit });
      acc = [];
    }
  }
  return groups;
}

// Preguntas de tipo «Elegir una opción» definidas en la configuración (en los eventos y en los
// valores por defecto de los grupos de eventos): id -> { label, options, groups? } (`groups` solo si alguna opción
// tiene límite; `options` son solo las etiquetas, sin «;45»). Los ids son uuid, así que
// no hace falta saber de qué evento o grupo viene cada una.
export function choiceQuestions(config) {
  const map = new Map();
  const add = (list) => {
    for (const f of Array.isArray(list) ? list : []) {
      if (f?.kind !== 'choice' || !f.id) continue;
      const parsed = String(f.options ?? '').split('\n').map(parseOption).filter((o) => o.label);
      const groups = optionGroups(parsed);
      map.set(String(f.id), { label: String(f.label ?? ''), options: parsed.map((o) => o.label), ...(groups.length ? { groups } : {}) });
    }
  };
  for (const e of config?.calendar?.events?.list ?? []) add(e?.customFields);
  for (const t of config?.['event-types']?.list ?? []) add(t?.defaults?.customFields);
  return map;
}

// Cuántas personas eligieron cada opción de cada pregunta «Elegir una opción»: se suma el
// «Número de personas» de cada inscripción que la eligió (solo las preguntas con alguna
// respuesta en `items`). Primero las opciones actuales, en su orden (con 0 si nadie la eligió),
// luego respuestas de opciones que ya no existen. `none`: personas sin responder.
// `registrations`: cuántas inscripciones hay detrás de cada cifra.
// -> [{ id, label, options: [{ value, count, registrations }], none, noneRegistrations, groups? }]
// `groups` (solo con límites): [{ values, limit, taken }], con las personas que ocupan cada grupo.
const peopleOf = (it) => (Number(it?.people) > 0 ? Number(it.people) : 1);
export function choiceCounts(items, questions) {
  const rows = items || [];
  const out = [];
  for (const [id, q] of questions) {
    const counts = new Map();
    let answered = 0;
    let answeredPeople = 0;
    for (const it of rows) {
      const a = (it.extra || []).find((e) => e.id === id);
      if (typeof a?.value !== 'string' || !a.value) continue;
      const c = counts.get(a.value) || { count: 0, registrations: 0 };
      c.count += peopleOf(it);
      c.registrations += 1;
      counts.set(a.value, c);
      answered += 1;
      answeredPeople += peopleOf(it);
    }
    if (!answered) continue;
    const zero = { count: 0, registrations: 0 };
    const options = q.options.map((value) => ({ value, ...(counts.get(value) || zero) }));
    for (const [value, c] of counts) if (!q.options.includes(value)) options.push({ value, ...c });
    const totalPeople = rows.reduce((n, it) => n + peopleOf(it), 0);
    const groups = q.groups?.map((g) => ({ ...g, taken: g.values.reduce((n, v) => n + (counts.get(v)?.count || 0), 0) }));
    out.push({ id, label: q.label, options, none: totalPeople - answeredPeople, noneRegistrations: rows.length - answered, ...(groups ? { groups } : {}) });
  }
  return out;
}

// Filtro por chips de «Elegir una opción»: { [idPregunta]: [opciones elegidas | NONE] }. Dentro de una pregunta las
// opciones elegidas se suman (O: quien eligió cualquiera de ellas); entre preguntas se combinan (Y).
export const NONE = '\u0000none';
export function toggleChip(filter, qid, value) {
  const cur = filter?.[qid] || [];
  const next = cur.includes(value) ? cur.filter((v) => v !== value) : [...cur, value];
  const { [qid]: _drop, ...rest } = filter || {};
  return next.length ? { ...rest, [qid]: next } : rest;
}
export function passesChips(filter, item) {
  return Object.entries(filter || {}).every(([qid, wanted]) => {
    const a = (item.extra || []).find((e) => e.id === qid);
    const val = typeof a?.value === 'string' && a.value ? a.value : null;
    return wanted.some((w) => (w === NONE ? val === null : val === w));
  });
}

export const choiceLine = (q) =>
  `${q.label}: ${q.options.map((o) => `${o.value} ${o.count}`).join(' · ')}${q.none ? ` · sin responder ${q.none}` : ''}`;

// Correos únicos (en minúsculas), listos para pegar en "Para/CCO".
export function uniqueEmails(items) {
  return [...new Set((items || []).map((i) => String(i.email || '').trim().toLowerCase()).filter(Boolean))];
}

const csvCell = (v) => {
  let s = String(v ?? '');
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`; // evita fórmulas al abrir en Excel/Calc
  return /[",\n\r;]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
// Respuestas a las preguntas extra del formulario: [{ id, label, value }] -> "Pregunta: respuesta" por línea.
export const extraText = (i) =>
  (i.extra || []).map((e) => `${e.label}: ${e.value === true ? 'Sí' : e.value === false ? 'No' : e.value}`).join('\n');
export const notesWithExtra = (i) => [i.notes, extraText(i)].filter(Boolean).join('\n');
const stamp = (ms) => new Date(ms).toLocaleString('es-ES', { dateStyle: 'short', timeStyle: 'short' });

// CSV con BOM (Excel lo abre en UTF-8) y ';' como separador (Excel en español).
export function toCsv(items) {
  const head = ['Evento', 'Alta', 'Responsable', 'Teléfono', 'Email', 'Personas', 'Observaciones'];
  const rows = (items || []).map((i) => [i.eventLabel, stamp(i.createdAt), i.name, i.phone, i.email, i.people, notesWithExtra(i)]);
  return '\ufeff' + [head, ...rows].map((r) => r.map(csvCell).join(';')).join('\r\n') + '\r\n';
}

export function downloadText(filename, text, type = 'text/csv;charset=utf-8') {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type }));
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

export const fileSafe = (s) => fold(s).replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60) || 'inscripciones';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

// Documento HTML autónomo para imprimir (o "guardar como PDF" desde el navegador): una
// sección por evento (salto de página entre eventos), con casilla de asistencia.
export function printHtml(groups, { title = 'Inscripciones', date = new Date() } = {}) {
  const sections = groups
    .map(
      (g) => `<section>
<h2>${esc(g.label)}</h2>
<p class="meta">${g.people} personas · ${g.count} inscripciones</p>
${(g.choices || []).map((q) => `<p class="meta">${esc(choiceLine(q))}</p>`).join('\n')}
<table><thead><tr><th class="chk">✓</th><th>Responsable</th><th>Teléfono</th><th class="num">Pers.</th><th>Observaciones</th></tr></thead><tbody>
${g.items
  .map(
    (i) => `<tr><td class="chk"><span class="box"></span></td><td>${esc(i.name)}<br><small>${esc(i.email)}</small></td><td>${esc(i.phone)}</td><td class="num">${esc(i.people)}</td><td class="notes">${esc(notesWithExtra(i))}</td></tr>`,
  )
  .join('\n')}
</tbody></table>
</section>`,
    )
    .join('\n');
  return `<!DOCTYPE html><html lang="es"><head><meta charset="utf-8"><title>${esc(title)}</title><style>
@page { margin: 14mm; }
body { font: 12px/1.4 -apple-system, "Segoe UI", Roboto, Arial, sans-serif; color: #111; }
h1 { font-size: 16px; margin: 0 0 2px; }
h2 { font-size: 15px; margin: 0 0 2px; }
.meta { margin: 0 0 8px; color: #555; }
.top { margin-bottom: 14px; color: #555; }
section { break-inside: auto; margin-bottom: 22px; }
section + section { break-before: page; }
table { width: 100%; border-collapse: collapse; }
th, td { border-bottom: 1px solid #bbb; padding: 5px 6px; text-align: left; vertical-align: top; }
th { border-bottom: 2px solid #333; font-size: 11px; text-transform: uppercase; letter-spacing: .03em; }
tr { break-inside: avoid; }
.num { text-align: right; white-space: nowrap; }
.chk { width: 22px; text-align: center; }
.box { display: inline-block; width: 12px; height: 12px; border: 1.5px solid #333; border-radius: 2px; }
.notes { white-space: pre-wrap; }
small { color: #555; }
</style></head><body>
<h1>${esc(title)}</h1>
<p class="top">Impreso el ${esc(date.toLocaleDateString('es-ES', { dateStyle: 'long' }))}. Contiene datos personales: no lo compartas y destrúyelo cuando termine el evento.</p>
${sections || '<p>No hay inscripciones.</p>'}
</body></html>`;
}

// Imprime con un iframe oculto (sin ventanas emergentes). Desde el diálogo de impresión
// del navegador también se puede elegir "Guardar como PDF".
export function printDocument(html) {
  const frame = document.createElement('iframe');
  frame.setAttribute('aria-hidden', 'true');
  frame.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0;';
  document.body.appendChild(frame);
  const cleanup = () => setTimeout(() => frame.remove(), 1000);
  frame.onload = () => {
    const w = frame.contentWindow;
    w.addEventListener('afterprint', cleanup);
    w.focus();
    w.print();
    setTimeout(cleanup, 60_000); // por si el navegador no emite afterprint
  };
  frame.srcdoc = html;
}
