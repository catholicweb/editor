<script setup>
// Where a place's details differ from Google Maps. Asked only when opened (the calls cost
// money) and kept in memory: Google's terms allow saving the place id and nothing else.
import { ref, computed, watch } from 'vue';
import { state } from '../lib/store.js';
import { meters } from '../lib/misas-api.js';

const places = computed(() => (state.config?.info?.places || []).filter((p) => p?.name));
const details = ref({}); // place id -> Google details
const choices = ref({}); // place name -> candidates to pick from
const error = ref('');
const busy = ref(false);
const checked = ref(false);
watch(() => state.slug, () => { details.value = {}; choices.value = {}; checked.value = false; error.value = ''; });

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
  if (!event.target.open || busy.value || checked.value) return;
  busy.value = true;
  error.value = '';
  const slug = state.slug;
  try {
    for (const place of places.value) {
      const at = coords(place);
      if (!place.googlePlaceId && at) {
        const found = (await get('find', { name: place.name, ...at })).places;
        if (state.slug !== slug) return;
        if (found.length === 1) place.googlePlaceId = found[0].id;
      }
      await load(place);
    }
    checked.value = true;
  } catch (e) {
    error.value = e.message;
  } finally {
    busy.value = false;
  }
}

async function search(place) {
  try {
    choices.value[place.name] = (await get('find', { name: place.name, ...coords(place), names: 1 })).places;
  } catch (e) {
    error.value = e.message;
  }
}

async function pick(place, id) {
  place.googlePlaceId = id;
  delete choices.value[place.name];
  try { await load(place); } catch (e) { error.value = e.message; }
}

function forget(place) {
  delete place.googlePlaceId;
  search(place);
}

const phone = (v) => String(v ?? '').replace(/\D/g, '').slice(-9);
const web = (v) => String(v ?? '').trim().toLowerCase().replace(/^https?:\/\//, '').replace(/^www\./, '').replace(/\/+$/, '');
const text = (v) => String(v ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

// Only what we have something to say about is compared.
function diffs(place) {
  const g = details.value[place.googlePlaceId];
  if (!g) return [];
  const contacts = [].concat(place.social || []).map((c) => String(c?.url ?? c).trim());
  const phones = contacts.filter((c) => /^\+?[\d\s().-]{9,}$/.test(c));
  const webs = contacts.filter((c) => /^(https?:\/\/|www\.)/i.test(c) && !/facebook|instagram|youtube|twitter|x\.com/i.test(c));
  const out = [];
  const add = (label, here, there) => out.push({ label, here, there: there || 'nada' });
  if (phones.length && !phones.some((p) => phone(p) === phone(g.nationalPhoneNumber))) add('Teléfono', phones.join(', '), g.nationalPhoneNumber);
  if (webs.length && !webs.some((w) => web(w) === web(g.websiteUri))) add('Web', webs.join(', '), g.websiteUri);
  if (place.address && !text(g.formattedAddress).includes(text(place.address))) add('Dirección', place.address, g.formattedAddress);
  const at = coords(place);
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
  .sort((a, b) => b.rows.length - a.rows.length));
const unmatched = computed(() => places.value.filter((p) => !p.googlePlaceId && coords(p)));
</script>

<template>
  <details class="google" @toggle="check">
    <summary>Comparar con Google Maps<template v-if="checked"> ({{ different.length }} con diferencias)</template></summary>
    <p class="muted">Lo que publiques aquí puede acabar en Google Maps. Datos de Google Maps: <a href="https://cloud.google.com/maps-platform/terms" target="_blank" rel="noopener">condiciones</a> y <a href="https://policies.google.com/privacy" target="_blank" rel="noopener">privacidad</a>.</p>
    <p v-if="busy" class="muted">Consultando…</p>
    <p v-if="error">{{ error }}</p>
    <div v-for="x in identified" :key="x.place.name" class="place">
      <strong>{{ x.place.name }}</strong>
      <p class="muted">En Google: {{ x.google.displayName?.text }} — {{ x.google.formattedAddress }}</p>
      <p v-if="!x.rows.length" class="muted">Sin diferencias.</p>
      <ul>
        <li v-for="r in x.rows" :key="r.label">{{ r.label }}: aquí {{ r.here }}; en Google Maps {{ r.there }}</li>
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
        <ul v-if="choices[p.name]">
          <li v-for="c in choices[p.name]" :key="c.id"><button type="button" @click="pick(p, c.id)">{{ c.displayName?.text }} — {{ c.formattedAddress }}</button></li>
          <li v-if="!choices[p.name].length">Google no encuentra nada con ese nombre cerca.</li>
        </ul>
      </div>
    </template>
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
.muted { color: var(--pe-muted); font-size: 12px; }
</style>
