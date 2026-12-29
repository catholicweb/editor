<script setup>
// Warning about misas.org. `show="events"`: where its weekly times differ from what the editor
// has now, with a way to fix either side. `show="places"`: which places could not be checked.
import { computed, ref, watch, onMounted } from 'vue';
import { getParish, searchParishes } from '../lib/misas-api.js';
import { compare, shownRows, toCorrect, rowText, point, withoutIgnored, ignoredRows, ignoreRow, restoreIgnored, matchesFields } from '../lib/compare.js';
import { fromMisas } from '../lib/sites/misas.js';
import { loadPlacePages, siteWeb } from '../lib/site-pages.js';
import { state } from '../lib/store.js';
import { generateId } from '../lib/calendar.js';
import { previewOrigin } from '../lib/preview-url.js';
import { compareWithMisas, eventKind } from '../lib/misas-compare.js';
import { groupDiffs, planFix, applyFix } from '../lib/misas-week.js';
import { loadMisasCheck } from '../lib/misas-fill.js';
import MisasPicker from './MisasPicker.vue';
import PlaceFieldModal from './PlaceFieldModal.vue';
import FieldFilter from './FieldFilter.vue';

const props = defineProps({ show: { type: String, required: true } });
const editing = ref(null); // { place, row }: the line whose field is being edited
const only = ref([]); // fields chosen to filter by: places differing on any of them are shown

// misas.org contact details of the identified places, by uri.
const parishes = ref({});
const around = ref({}); // uri -> the church in a search around the place, with coordinates
const pages = ref(null);
const uriOf = (v) => String(v ?? '').trim().replace(/[?#].*$/, '').replace(/\/+$/, '').split('/').pop();
watch(() => (state.config?.info?.places || []).map((p) => uriOf(p?.misasUri)).join(), async () => {
  if (props.show !== 'places') return;
  for (const place of state.config?.info?.places || []) {
    const uri = uriOf(place?.misasUri);
    if (!uri) continue;
    if (!parishes.value[uri]) parishes.value[uri] = await getParish(state.apiBase, uri).catch(() => undefined);
    const at = point(place.geo);
    if (at && !around.value[uri]) {
      const found = await searchParishes(state.apiBase, at.lat, at.lon).catch(() => null);
      around.value[uri] = found?.parishes.find((p) => p.uri === uri);
    }
  }
}, { immediate: true });
// Every row of a place against its misas.org page, or null while that is not loaded.
function compareOf(place) {
  const uri = uriOf(place?.misasUri);
  const parish = parishes.value[uri];
  if (!parish) return null;
  return compare(place, fromMisas(parish, around.value[uri]), state.config.info, siteWeb(state.config, state.slug, pages.value, place));
}
const contacts = computed(() => (state.config?.info?.places || []).flatMap((place) => {
  const all = compareOf(place);
  if (!all) return [];
  const visible = withoutIgnored(all, place, 'misas'); // not the ones marked as correct
  const wrong = toCorrect(visible);
  return wrong.length ? [{ place, rows: shownRows(visible), wrong, uri: uriOf(place.misasUri) }] : [];
}));
const shownContacts = computed(() => contacts.value.filter((x) => matchesFields(x.rows, only.value)));
// Places with differences marked as correct, so that they can be shown again.
const withIgnored = computed(() => (state.config?.info?.places || []).filter((place) => {
  const all = compareOf(place);
  return all && ignoredRows(all, place, 'misas').length;
}));

function contactMail(x) {
  const name = x.place.fullName || x.place.name;
  const body = ['Buenos días:', '', `Los datos de contacto de ${name} no están actualizados.`, `https://misas.org/p/${encodeURIComponent(x.uri)}`, '',
    ...x.wrong.filter((r) => r.here).map((r) => `${r.label}: aparece ${r.there || 'nada'}; lo correcto es ${r.here}`), '', 'Un saludo,'].join('\r\n');
  return `mailto:horarios@misas.org?subject=${encodeURIComponent(`Corrección de datos: ${name}`)}&body=${encodeURIComponent(body)}`;
}

const check = ref(null);
const siteUrl = computed(() => previewOrigin(state.config, state.slug));

onMounted(async () => {
  check.value = await loadMisasCheck(state.config, state.slug);
  pages.value = await loadPlacePages(state.config, state.slug);
});

// Without a published check the unidentified places are still worth showing.
const result = computed(() => compareWithMisas(state.config, check.value || { week: [], places: [] }));

const picking = ref(null); // the place whose parish is being chosen
const unidentified = computed(() => (state.config?.info?.places || []).filter((p) => p?.name && p.geo && !p.misasUri).map((p) => p.name));

function wrongPlace(place) {
  delete place.misasUri;
  picking.value = place;
}
const placeNamed = (name) => state.config.info.places.find((p) => p?.name === name);

const fixing = ref(null); // { key, kind, place, plan } waiting for confirmation
const fixed = ref(false);

function preview(p) {
  fixed.value = false;
  const { type } = eventKind(state.config, p.kind);
  fixing.value = { key: p.key, kind: p.kind, place: p.place, plan: planFix(p.diffs, p.kind, !!type) };
}

function apply() {
  const { kind, place, plan } = fixing.value;
  applyFix(state.config.calendar.events.list, place, plan.ops, () => generateId('evt'), eventKind(state.config, kind));
  fixing.value = null;
  fixed.value = true;
}

function mailto(place) {
  const what = place.kind === 'adoration' ? 'adoración' : 'misas';
  const body = [
    'Buenos días:',
    '',
    `El horario semanal de ${what} de ${place.name} no está actualizado.`,
    ...(place.misasUri ? [`https://misas.org/p/${encodeURIComponent(place.misasUri)}`] : []),
    '',
    ...groupDiffs(place.diffs, place.kind).map((g) => `${g.label}: aparece ${g.misas}; lo correcto es ${g.web}`),
    '',
    `Más información: ${siteUrl.value}${place.page || ''}`,
    '',
    'Un saludo,',
  ].join('\r\n');
  return `mailto:horarios@misas.org?subject=${encodeURIComponent(`Corrección de horario de ${what}: ${place.name}`)}&body=${encodeURIComponent(body)}`;
}
</script>

<template>
  <div class="misas">
    <p v-if="show === 'events' && fixed" class="muted">Calendario actualizado. Revísalo y publica los cambios.</p>
    <details v-if="show === 'events' && result.different.length" class="warn">
      <summary>Horarios distintos a misas.org ({{ result.different.length }})</summary>
      <p class="muted">Horario semanal habitual, sin festivos.</p>
      <div v-for="p in result.different" :key="p.key" class="place">
        <strong>{{ p.name }}{{ p.kind === 'adoration' ? ' (adoración)' : '' }}</strong>
        <ul>
          <li v-for="g in groupDiffs(p.diffs, p.kind)" :key="g.label">{{ g.label }}: aquí {{ g.web }}; en misas.org {{ g.misas }}</li>
        </ul>
        <p v-if="p.notes.length" class="muted">misas.org anota: {{ p.notes.join('; ') }}</p>
        <div v-if="fixing && fixing.key === p.key" class="plan">
          <ul>
            <li v-for="op in fixing.plan.ops" :key="op.label">{{ op.label }}</li>
          </ul>
          <p v-if="fixing.plan.manual.length" class="muted">Hay que cambiar a mano: {{ fixing.plan.manual.join('; ') }}.</p>
          <div class="actions">
            <button v-if="fixing.plan.ops.length" type="button" class="btn" @click="apply">Aplicar cambios</button>
            <button type="button" class="btn" @click="fixing = null">Cancelar</button>
          </div>
        </div>
        <div v-else class="actions">
          <button type="button" class="btn" @click="preview(p)">Corregir mi calendario</button>
          <a class="btn" :href="mailto(p)">Avisar a misas.org</a>
        </div>
      </div>
    </details>
    <template v-if="show === 'places'">
      <details v-if="unidentified.length || contacts.length" class="warn">
        <summary>Lugares: diferencias con misas.org ({{ unidentified.length + contacts.length }})</summary>
        <FieldFilter v-if="contacts.length" v-model="only" />
        <p v-if="only.length && !shownContacts.length" class="muted">Ningún lugar con diferencias en esos campos.</p>
        <div v-for="x in shownContacts" :key="x.place.name" class="place">
          <strong>{{ x.place.name }}</strong>
          <ul>
            <li v-for="r in x.rows" :key="r.key" :class="{ match: only.includes(r.key) }">
              {{ rowText(r, 'misas.org') }}
              <button v-if="r.there" type="button" class="btn small" @click="editing = { place: x.place, row: r }">Actualizar nuestra información</button>
              <button type="button" class="btn small" title="No volver a sugerirlo mientras misas.org diga lo mismo" @click="ignoreRow(x.place, 'misas', r)">Es correcto, ignorar</button>
            </li>
          </ul>
          <div class="actions">
            <a v-if="x.wrong.some((r) => r.here)" class="btn" :href="contactMail(x)">Actualizar información en misas.org</a>
            <button type="button" class="btn" @click="wrongPlace(x.place)">No es este lugar</button>
          </div>
        </div>
        <div v-for="name in (only.length ? [] : unidentified)" :key="name" class="place">
          <strong>{{ name }}</strong>
          <p class="muted">Sin identificar en misas.org</p>
          <div class="actions"><button type="button" class="btn" @click="picking = placeNamed(name)">Elegir</button></div>
        </div>
      </details>
      <div v-if="result.noGeo.length" class="muted">
        Sin coordenadas, no se comprueban. Puedes elegirlos pegando su enlace:
        <div class="actions">
          <button v-for="name in result.noGeo" :key="name" type="button" class="btn" @click="picking = placeNamed(name)">Elegir {{ name }}</button>
        </div>
      </div>
      <p v-if="withIgnored.length" class="muted">
        Diferencias ignoradas en {{ withIgnored.map((p) => p.name).join(', ') }}.
        <button type="button" class="btn small" @click="withIgnored.forEach((p) => restoreIgnored(p, 'misas'))">Volver a mostrarlas</button>
      </p>
    </template>
    <MisasPicker v-if="picking" :place="picking" @close="picking = null" />
    <PlaceFieldModal v-if="editing" :place="editing.place" :row="editing.row" site="misas.org" prefill @close="editing = null" />
  </div>
</template>

<style scoped>
.misas { display: flex; flex-direction: column; gap: 6px; font-size: 13px; color: var(--pe-text); }
.misas p { margin: 0; }
.warn { border: 1px solid var(--pe-danger); background: var(--pe-danger-soft); border-radius: var(--pe-radius); padding: 10px 12px; }
.warn summary { cursor: pointer; font-weight: 600; }
.warn ul { margin: 4px 0; padding-left: 18px; }
.place { margin-top: 10px; }
.actions { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 6px; }
.btn { font: inherit; padding: 6px 12px; border: 1px solid var(--pe-border); border-radius: var(--pe-radius-sm); background: var(--pe-panel); color: var(--pe-text); text-decoration: none; cursor: pointer; }
.btn.small { padding: 2px 8px; font-size: 12px; }
.muted { color: var(--pe-muted); font-size: 12px; }
.match { font-weight: 600; }
</style>
