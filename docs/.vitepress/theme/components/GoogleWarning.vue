<script setup>
// Where a place's details differ from Google Maps. Asked only when opened (the calls cost
// money) and kept in memory: Google's terms allow saving the place id and nothing else.
import { ref, computed, watch, watchEffect } from 'vue';
import { state } from '../lib/store.js';
import { meters } from '../lib/misas-api.js';
import { phone, web, sameAddress, contactsOf, differs } from '../lib/contacts.js';
import { parseMapsLink } from '../lib/map-links.js';
import PlacePicker from './PlacePicker.vue';
import { rejectMatch, isRejected } from '../lib/rejected.js';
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
const emit = defineEmits(['edit']); // (place, field name)
const FIELD = { 'Teléfono': 'social', Web: 'social', 'Dirección': 'address', 'Ubicación': 'geo' };

// Remembered in this browser, per site: only whether a place differed, never what Google said.
const DAY = 86400000;
const key = () => `google-check:${state.slug}`;
const read = () => { try { return JSON.parse(localStorage.getItem(key())) || {}; } catch { return {}; } };
const store = ref(read());
// The number changes when the comparison rules do, so that places are looked at again.
const sig = (p) => JSON.stringify([2, p.social, p.address, p.geo, state.config?.info?.social, places.value.length === 1]);
// Differs, was edited here, or has not been looked at for a while (spread over 20-40 days).
const due = (p) => {
  const s = store.value[p.googlePlaceId];
  return !s || s.differs || s.sig !== sig(p) || Date.now() > s.until;
};
watch(() => state.slug, () => { store.value = read(); details.value = {}; picking.value = null; checked.value = false; error.value = ''; });

async function get(path, params) {
  const base = String(state.apiBase || 'https://api.parroquia.app').replace(/\/+$/, '');
  const res = await fetch(`${base}/sites/${encodeURIComponent(state.slug)}/google/${path}?${new URLSearchParams(params)}`, { headers: { Authorization: `Bearer ${state.editorToken}` } });
  if (!res.ok) throw new Error(res.status === 503 ? 'La comparación con Google aún no está configurada.' : 'No se ha podido consultar Google Maps.');
  return res.json();
}

const coords = (p) => {
  const [lat, lon] = String(p.geo || '').split(',').map((s) => parseFloat(s));
  return Number.isFinite(lat) && Number.isFinite(lon) ? { lat, lon } : null;
};

async function load(place) {
  const id = place.googlePlaceId;
  if (id && !details.value[id]) details.value[id] = await get('place', { id });
}

async function check(event) {
  if (!event.target.open || busy.value) return;
  busy.value = true;
  error.value = '';
  const slug = state.slug;
  try {
    for (const place of places.value) {
      const at = coords(place);
      if (!place.googlePlaceId && at) {
        const found = (await get('find', { name: place.name, ...at })).places;
        if (state.slug !== slug) return;
        if (found.length === 1 && !isRejected('google', slug, place.id || place.name, found[0].id)) place.googlePlaceId = found[0].id;
      }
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

async function search(place) {
  const at = coords(place);
  picking.value = { place, items: [], loading: !!at, error: '', found: [], pasting: false, pasteError: '' };
  // Without coordinates there is nothing around to list: only the pasted link.
  if (!at) return;
  const current = picking.value;
  try {
    current.items = (await get('find', { name: place.name, ...at, names: 1 })).places.map(item(at));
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
        const near = (await get('find', { name: link.name || current.place.name, ...at, names: 1 })).places;
        current.found = near.sort((a, b) => distance(at, a) - distance(at, b)).slice(0, 4).map(item(at));
      }
    }
    if (!current.found.length) current.pasteError = 'No se ha encontrado el sitio con ese enlace. Ábrelo en Google Maps, pulsa sobre el templo y copia el enlace de «Compartir».';
  } catch (e) {
    current.pasteError = e.message;
  }
  current.pasting = false;
}

async function pick(id) {
  const { place } = picking.value;
  place.googlePlaceId = id;
  picking.value = null;
  try { await load(place); } catch (e) { error.value = e.message; }
}

function forget(place) {
  rejectMatch('google', state.slug, place.id || place.name, place.googlePlaceId);
  delete place.googlePlaceId;
  search(place);
}

// Only what we have something to say about is compared.
function diffs(place) {
  const g = details.value[place.googlePlaceId];
  if (!g) return [];
  const { phones, webs } = contactsOf(place);
  const general = contactsOf(state.config.info);
  const out = [];
  const add = (label, here, there) => out.push({ label, here, there: there || 'nada' });
  if (differs(g.nationalPhoneNumber, phones, general.phones, places.value.length === 1, phone)) add('Teléfono', (phones.length ? phones : general.phones).join(', ') || 'nada', g.nationalPhoneNumber);
  const site = siteWeb(state.config, state.slug, pages.value, place);
  const accepted = [site, ...webs].filter(Boolean);
  if (accepted.length && ![...accepted, ...general.webs].some((w) => web(w) === web(g.websiteUri))) add('Web', site || webs.join(', '), g.websiteUri);
  if (g.formattedAddress && (!place.address || !sameAddress(place.address, g.formattedAddress))) add('Dirección', place.address || 'nada', g.formattedAddress);
  const at = coords(place);
  if (!at && g.location) add('Ubicación', 'nada', `${g.location.latitude}, ${g.location.longitude}`);
  if (at && g.location) {
    const far = meters(at, { lat: g.location.latitude, lon: g.location.longitude });
    if (far > 100) add('Ubicación', 'la del editor', `a ${Math.round(far)} m`);
  }
  return out;
}

const mapsUrl = (p) => `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(p.name)}&query_place_id=${p.googlePlaceId}`;
const different = computed(() => places.value.map((place) => ({ place, rows: diffs(place) })).filter((x) => x.rows.length));
// Every identified place, those with differences first, so that wrong matches can be seen.
const identified = computed(() => places.value
  .filter((p) => details.value[p.googlePlaceId])
  .map((place) => ({ place, google: details.value[place.googlePlaceId], rows: diffs(place) }))
  .filter((x) => x.rows.length));
watchEffect(() => {
  const fetched = places.value.filter((p) => details.value[p.googlePlaceId]);
  if (!fetched.length) return;
  const next = { ...read() };
  for (const p of fetched) {
    next[p.googlePlaceId] = { differs: diffs(p).length > 0, sig: sig(p), until: Date.now() + (20 + Math.random() * 20) * DAY };
  }
  store.value = next;
  try { localStorage.setItem(key(), JSON.stringify(next)); } catch { /* no storage */ }
});
const count = computed(() => places.value.filter((p) => store.value[p.googlePlaceId]?.differs).length);
const unmatched = computed(() => places.value.filter((p) => !p.googlePlaceId));
const searchUrl = (p) => `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent([p.name, p.address || p.geo].filter(Boolean).join(' '))}`;
</script>

<template>
  <details class="google" :class="{ warn: count }" @toggle="check">
    <summary>Comparar con Google Maps<template v-if="count"> ({{ count }} con diferencias)</template></summary>
    <p class="muted">Lo que publiques aquí puede acabar en Google Maps. Datos de Google Maps: <a href="https://cloud.google.com/maps-platform/terms" target="_blank" rel="noopener">condiciones</a> y <a href="https://policies.google.com/privacy" target="_blank" rel="noopener">privacidad</a>.</p>
    <p v-if="busy" class="muted">Consultando…</p>
    <p v-if="error">{{ error }}</p>
    <p v-if="checked && !identified.length">Sin diferencias en los lugares identificados.</p>
    <div v-for="x in identified" :key="x.place.name" class="place">
      <strong>{{ x.place.name }}</strong>
      <p class="muted">En Google: {{ x.google.displayName?.text }} — {{ x.google.formattedAddress }}</p>
      <ul>
        <li v-for="r in x.rows" :key="r.label">
          {{ r.label }}: aquí {{ r.here }}; en Google Maps {{ r.there }}
          <button v-if="r.label !== 'Web'" type="button" class="btn small" @click="emit('edit', x.place, FIELD[r.label])">Actualizar nuestra información</button>
        </li>
      </ul>
      <div class="actions">
        <a class="btn" :href="mapsUrl(x.place)" target="_blank" rel="noopener" title="En Maps, pulsa «Sugerir un cambio»">Sugerir cambio en Maps</a>
        <a class="btn" href="https://business.google.com/add" target="_blank" rel="noopener">Reclamar en Google</a>
        <button type="button" class="btn" @click="forget(x.place)">No es este lugar</button>
      </div>
    </div>
    <template v-if="checked || unmatched.length < places.length">
      <div v-for="p in unmatched" :key="p.name" class="place">
        <strong>{{ p.name }}</strong>
        <div class="actions"><span class="muted">Sin identificar</span><button type="button" class="btn" @click="search(p)">Elegir</button></div>
      </div>
    </template>
    <PlacePicker v-if="picking" :title="`${picking.place.name} en Google Maps`" :subtitle="picking.place.address || picking.place.geo"
      :items="picking.items" :loading="picking.loading" :error="picking.error" @pick="pick"
      :found="picking.found" :pasting="picking.pasting" :paste-error="picking.pasteError" :search-url="searchUrl(picking.place)" @paste="paste" @more="search(picking.place)" @close="picking = null" />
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
</style>
