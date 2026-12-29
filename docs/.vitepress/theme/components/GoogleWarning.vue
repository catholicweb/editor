<script setup>
// Where a place's details differ from Google Maps. Asked only when opened (the calls cost
// money) and kept in memory: Google's terms allow saving the place id and nothing else.
import { ref, computed, watch, watchEffect } from 'vue';
import { state } from '../lib/store.js';
import { meters } from '../lib/misas-api.js';
import { compare, shownRows, toCorrect, rowText, point, withoutIgnored, ignoredRows, ignoreRow, restoreIgnored, matchesFields } from '../lib/compare.js';
import { fromGoogle, googleGet } from '../lib/sites/google.js';
import { parseMapsLink } from '../lib/map-links.js';
import PlacePicker from './PlacePicker.vue';
import PlaceFieldModal from './PlaceFieldModal.vue';
import FieldFilter from './FieldFilter.vue';
import { loadPlacePages, siteWeb } from '../lib/site-pages.js';

const places = computed(() => (state.config?.info?.places || []).filter((p) => p?.name));
const details = ref({}); // place id -> Google details
const picking = ref(null); // { place, items, loading, error }
const pages = ref(null);
watch(() => state.slug, async () => {
  pages.value = null;
  pages.value = await loadPlacePages(state.config, state.slug);
}, { immediate: true });
const error = ref('');
const busy = ref(false);
const checked = ref(false);
const editing = ref(null); // { place, row }: the line whose field is being edited
const only = ref([]); // fields chosen to filter by: places differing on any of them are shown

// Remembered in this browser, per site: only whether a place differed, never what Google said.
const DAY = 86400000;
const key = () => `google-check:${state.slug}`;
const read = () => { try { return JSON.parse(localStorage.getItem(key())) || {}; } catch { return {}; } };
const store = ref(read());
// The number changes when the comparison rules do, so that places are looked at again.
const sig = (p) => JSON.stringify([4, p.name, p.fullName, p.social, p.address, p.geo, state.config?.info?.social]);
// Differs, was edited here, or has not been looked at for a while (spread over 20-40 days).
const due = (p) => {
  const s = store.value[p.googlePlaceId];
  return !s || s.differs || s.sig !== sig(p) || Date.now() > s.until;
};
watch(() => state.slug, () => { store.value = read(); details.value = {}; picking.value = null; checked.value = false; error.value = ''; only.value = []; });

const get = (path, params) => googleGet(state, path, params);
const coords = (p) => point(p.geo);

async function load(place) {
  const id = place.googlePlaceId;
  if (id && !details.value[id]) details.value[id] = await get('place', { id });
}

// «Comprobar ahora» on a place that was not asked about this time.
async function recheck(place) {
  error.value = '';
  try { await load(place); } catch (e) { error.value = e.message; }
}

async function check(event) {
  if (!event.target.open || busy.value) return;
  busy.value = true;
  error.value = '';
  const slug = state.slug;
  try {
    // Our website is the place's page: wait for the list of pages before comparing.
    pages.value = pages.value || await loadPlacePages(state.config, slug);
    for (const place of places.value) {
      if (state.slug !== slug) return;
      if (place.googlePlaceId && due(place)) await load(place);
    }
    checked.value = true;
  } catch (e) {
    error.value = e.message;
  } finally {
    busy.value = false;
  }
}

const distance = (at, c) => (c.location ? meters(at, { lat: c.location.latitude, lon: c.location.longitude }) : Infinity);
const item = (at) => (c) => {
  const d = at && c.location ? `${Math.round(distance(at, c))} m · ` : '';
  return { key: c.id, name: c.displayName?.text, detail: d + c.formattedAddress };
};

// What Google Maps and misas.org call the place, not our nickname for it.
const realName = (p) => p.fullName || p.name;

// The places within 500 m: churches, or else (the API decides) places of any type.
async function search(place) {
  const at = coords(place);
  picking.value = { place, items: [], loading: !!at, error: '', notice: '', found: [], pasting: false, pasteError: '' };
  // Without coordinates there is nothing around to list: only the pasted link.
  if (!at) return;
  const current = picking.value;
  try {
    const { places: near, fallback } = await get('find', { ...at, nearby: 1 });
    current.items = near.map(item(at));
    if (fallback && near.length) current.notice = 'No hay iglesias a menos de 500 m. Estos son otros lugares cercanos.';
  } catch (e) {
    current.error = e.message;
  }
  current.loading = false;
}

// What the link points to is listed, to be confirmed with a tap.
async function paste(text) {
  const current = picking.value;
  current.found = [];
  current.pasteError = '';
  let link = parseMapsLink(text);
  current.pasting = true;
  try {
    if (link?.short) link = parseMapsLink((await get('resolve', { url: link.short })).url);
    if (link?.id) {
      current.found = [item(coords(current.place))(await get('place', { id: link.id }))];
    } else if (link && !link.short) {
      const at = link.at || coords(current.place);
      if (at) {
        const near = (await get('find', { name: link.name || 'parroquia', ...at, names: 1 })).places;
        current.found = near.sort((a, b) => distance(at, a) - distance(at, b)).slice(0, 4).map(item(at));
      }
    }
    if (!current.found.length) current.pasteError = 'No se ha encontrado el sitio con ese enlace. Ábrelo en Google Maps, pulsa sobre el templo y copia el enlace de «Compartir».';
  } catch (e) {
    current.pasteError = e.message;
  }
  current.pasting = false;
}

// The id is what gets stored in the place (and so in config.json): a bare Google place id.
async function pick(id) {
  const { place } = picking.value;
  const clean = String(id ?? '').replace(/^places\//, '');
  picking.value = null;
  if (!/^[\w-]{10,300}$/.test(clean)) {
    error.value = 'Google Maps ha dado un identificador no válido. Prueba con otro resultado.';
    return;
  }
  place.googlePlaceId = clean;
  try { await load(place); } catch (e) { error.value = e.message; }
}

function forget(place) {
  delete place.googlePlaceId;
  search(place);
}

// Every row, including the differences marked as correct.
function allRows(place) {
  const g = details.value[place.googlePlaceId];
  return g ? compare(place, fromGoogle(g), state.config.info, siteWeb(state.config, state.slug, pages.value, place)) : [];
}
const compared = (place) => withoutIgnored(allRows(place), place, 'google');

const mapsUrl = (p) => `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(realName(p))}&query_place_id=${p.googlePlaceId}`;
// Every identified place, those with something to correct first.
const identified = computed(() => places.value
  .filter((p) => details.value[p.googlePlaceId])
  .map((place) => {
    const rows = compared(place);
    return { place, google: details.value[place.googlePlaceId], rows: shownRows(rows), wrong: toCorrect(rows).length, ignored: ignoredRows(allRows(place), place, 'google') };
  })
  .sort((a, b) => b.wrong - a.wrong));
watchEffect(() => {
  const fetched = places.value.filter((p) => details.value[p.googlePlaceId]);
  if (!fetched.length) return;
  const next = { ...read() };
  for (const p of fetched) {
    next[p.googlePlaceId] = { differs: toCorrect(compared(p)).length > 0, sig: sig(p), until: Date.now() + (20 + Math.random() * 20) * DAY };
  }
  store.value = next;
  try { localStorage.setItem(key(), JSON.stringify(next)); } catch { /* no storage */ }
});
const visible = computed(() => identified.value.filter((x) => matchesFields(x.rows, only.value)));
const count = computed(() => places.value.filter((p) => store.value[p.googlePlaceId]?.differs).length);
// Identified by their saved id but not asked about this time (checked recently, no differences,
// or the call failed): they stay in the list, and no call is made for them.
const resting = computed(() => places.value.filter((p) => p.googlePlaceId && !details.value[p.googlePlaceId]));
const unmatched = computed(() => places.value.filter((p) => !p.googlePlaceId));
const searchUrl = (p) => `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent([realName(p), p.address || p.geo].filter(Boolean).join(' '))}`;
</script>

<template>
  <details class="google" :class="{ warn: count }" @toggle="check">
    <summary>Comparar con Google Maps<template v-if="count"> ({{ count }} con diferencias)</template></summary>
    <p class="muted">Lo que publiques aquí puede acabar en Google Maps. Datos de Google Maps: <a href="https://cloud.google.com/maps-platform/terms" target="_blank" rel="noopener">condiciones</a> y <a href="https://policies.google.com/privacy" target="_blank" rel="noopener">privacidad</a>.</p>
    <p v-if="busy" class="muted">Consultando…</p>
    <p v-if="error">{{ error }}</p>
    <p v-if="checked && identified.length && !identified.some((x) => x.wrong)">Sin diferencias en los lugares identificados.</p>
    <FieldFilter v-if="only.length || identified.some((x) => x.rows.length)" v-model="only" />
    <p v-if="only.length && !visible.length" class="muted">Ningún lugar con diferencias en esos campos.</p>
    <div v-for="x in visible" :key="x.place.name" class="place">
      <strong>{{ x.place.name }}</strong>
      <p class="muted">En Google: {{ x.google.displayName?.text }} — {{ x.google.formattedAddress }}</p>
      <ul>
        <li v-for="r in x.rows" :key="r.key" :class="{ match: only.includes(r.key) }">
          {{ rowText(r, 'Google Maps') }}
          <button type="button" class="btn small" @click="editing = { place: x.place, row: r }">Actualizar nuestra información</button>
          <button type="button" class="btn small" title="No volver a sugerirlo mientras Google Maps diga lo mismo" @click="ignoreRow(x.place, 'google', r)">Es correcto, ignorar</button>
        </li>
      </ul>
      <p v-if="x.ignored.length" class="muted">Diferencias ignoradas: {{ x.ignored.map((r) => r.label).join(', ') }}. <button type="button" class="btn small" @click="restoreIgnored(x.place, 'google')">Volver a mostrarlas</button></p>
      <div class="actions">
        <a class="btn" :href="mapsUrl(x.place)" target="_blank" rel="noopener" title="En Maps, pulsa «Sugerir un cambio»">Sugerir cambio en Maps</a>
        <a class="btn" href="https://business.google.com/add" target="_blank" rel="noopener">Reclamar en Google</a>
        <button type="button" class="btn" @click="forget(x.place)">No es este lugar</button>
      </div>
    </div>
    <template v-if="!busy && !only.length">
      <div v-for="p in resting" :key="p.name" class="place">
        <strong>{{ p.name }}</strong>
        <p class="muted">Identificado en Google Maps. Sin diferencias en la última comprobación.</p>
        <div class="actions">
          <a class="btn" :href="mapsUrl(p)" target="_blank" rel="noopener">Ver en Maps</a>
          <button type="button" class="btn" @click="recheck(p)">Comprobar ahora</button>
          <button type="button" class="btn" @click="forget(p)">No es este lugar</button>
        </div>
      </div>
    </template>
    <template v-if="(checked || unmatched.length < places.length) && !only.length">
      <div v-for="p in unmatched" :key="p.name" class="place">
        <strong>{{ p.name }}</strong>
        <div class="actions"><span class="muted">Sin identificar</span><button type="button" class="btn" @click="search(p)">Elegir</button></div>
      </div>
    </template>
    <PlacePicker v-if="picking" :title="`${realName(picking.place)} en Google Maps`" :subtitle="picking.place.address || picking.place.geo"
      :items="picking.items" :loading="picking.loading" :error="picking.error" :notice="picking.notice" empty-text="No hay nada a menos de 500 m. Pega el enlace del sitio en Google Maps."
      :found="picking.found" :pasting="picking.pasting" :paste-error="picking.pasteError" :search-url="searchUrl(picking.place)"
      @pick="pick" @paste="paste" @more="search(picking.place)" @close="picking = null" />
    <PlaceFieldModal v-if="editing" :place="editing.place" :row="editing.row" site="Google Maps" @close="editing = null" />
  </details>
</template>

<style scoped>
.google { font-size: 13px; color: var(--pe-text); border: 1px solid var(--pe-border); border-radius: var(--pe-radius); padding: 10px 12px; }
.google summary { cursor: pointer; font-weight: 600; }
.google p { margin: 2px 0; }
.place { margin-top: 10px; padding-top: 8px; border-top: 1px solid var(--pe-border); }
.actions { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; margin-top: 6px; }
.btn { font: inherit; padding: 6px 12px; border: 1px solid var(--pe-border); border-radius: var(--pe-radius-sm); background: var(--pe-panel); color: var(--pe-text); text-decoration: none; cursor: pointer; }
.google ul { margin: 4px 0; padding-left: 18px; }
.google.warn { border-color: var(--pe-danger); background: var(--pe-danger-soft); }
.btn.small { padding: 2px 8px; font-size: 12px; }
.muted { color: var(--pe-muted); font-size: 12px; }
.match { font-weight: 600; }
</style>
