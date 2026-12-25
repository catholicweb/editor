<script setup>
import { ref, watch } from 'vue';
import { state } from '../lib/store.js';
import { ensurePath } from '../lib/schema.js';
import { recurrenceLabel, generateId } from '../lib/calendar.js';
import { foldText } from '../lib/fold.js';
import PeIcon from './PeIcon.vue';

// The «+ Añadir» modal of the places list: search by name and/or nearby, then add.
const props = defineProps({
  list: { type: Array, required: true }, // places list the selection is appended to
  eventsPath: { type: String, default: 'calendar.events.list' }, // config dot-path to the events ARRAY
});
const emit = defineEmits(['close', 'manual']);

// Our AWS Lambda quick-find proxy for misas.org parishsearch. The direct
// misas.org endpoint sends no CORS headers, so the browser blocks it; this
// lambda echoes Access-Control-Allow-Origin and returns the same data under
// { morg: { data: [...] } }.
const LAMBDA_QUICK_FIND_URL = 'https://5ejmibz3st5c2bwdloszdeck3u0qauwt.lambda-url.eu-west-1.on.aws/quick-find';
const SEARCH_RADIUS_M = 30000;

const query = ref('');
const onlyTemples = ref(true);
const nearby = ref(false);
const isLoading = ref(false);
const searched = ref(false);
const error = ref('');
const results = ref([]);
const userLocation = ref(null);

// Get user's current location
async function getUserLocation() {
  return new Promise((resolve, reject) => {
    // Check if we're in a browser environment (not SSR)
    if (!navigator?.geolocation) {
      reject(new Error('Tu navegador no soporta geolocalización'));
      return;
    }

    navigator.geolocation.getCurrentPosition(
      (position) => {
        resolve({
          lat: position.coords.latitude,
          lon: position.coords.longitude,
        });
      },
      (err) => {
        reject(new Error('No se pudo obtener tu ubicación: ' + err.message));
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  });
}

// Fetch with a client-side timeout (AbortController) so a slow/ungovernable
// upstream (Photon, quick-find lambda) can never leave the modal stuck on the spinner.
async function fetchWikimediaImages(lat, lon) {
  const url = `https://commons.wikimedia.org/w/api.php?action=query&origin=*&generator=geosearch&ggscoord=${lat}|${lon}&ggsradius=500&ggsnamespace=6&ggslimit=20&prop=imageinfo|coordinates&iiprop=url|extmetadata&format=json`;
  try {
    const res = await fetchWithTimeout(url, 10000);
    if (!res.ok) return [];
    const data = await res.json();
    const images = [];
    if (data.query && data.query.pages) {
      for (const page of Object.values(data.query.pages)) {
        if (page.imageinfo && page.imageinfo[0]) {
          let imgUrl = page.imageinfo[0].url;
          // Use 250px thumbnail from Wikimedia Commons
          try {
            const u = new URL(imgUrl);
            const p = u.pathname.split('/');
            const idx = p.indexOf('commons');
            if (idx !== -1 && p.length >= idx + 3) {
              const after = p.slice(idx + 1);
              const hash1 = after[0];
              const hash2 = after[1];
              const filename = after[after.length - 1];
              imgUrl = `https://upload.wikimedia.org/wikipedia/commons/thumb/${hash1}/${hash2}/${filename}/250px-${filename}`;
            }
          } catch (e) { /* keep original */ }
          const artistVal = page.imageinfo[0].extmetadata && page.imageinfo[0].extmetadata.Artist && page.imageinfo[0].extmetadata.Artist.value;
          if (artistVal && imgUrl) {
            const m = String(artistVal).match(/User:([^"<>]+)/);
            if (m && m[1]) {
              const photographer = m[1].trim();
              const sep = imgUrl.includes('?') ? '&' : '?';
              imgUrl = imgUrl + sep + 'photographer=' + encodeURIComponent(photographer);
            }
          }
          if (imgUrl) images.push(imgUrl);
        }
      }
    }
    return images;
  } catch (e) {
    return [];
  }
}

function fetchWithTimeout(url, ms) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), ms);
  return fetch(url, { signal: controller.signal }).finally(() => clearTimeout(timer));
}

// Upcoming representative days probed by searchMisasAPI: the next weekday, the
// next Saturday (vigils) and the next Sunday (holy-day masses), all > today.
function nextDayWithDow(dow) {
  const today = new Date();
  for (let i = 1; i <= 7; i++) {
    const d = new Date(today);
    d.setDate(today.getDate() + i);
    if (d.getDay() === dow) return d;
  }
  return new Date(today); // unreachable
}
function nextWeekday() {
  const today = new Date();
  for (let i = 1; i <= 7; i++) {
    const d = new Date(today);
    d.setDate(today.getDate() + i);
    const day = d.getDay(); // 0 Sun .. 6 Sat
    if (day >= 1 && day <= 5) return d;
  }
  return new Date(today);
}
function nextSaturday() { return nextDayWithDow(6); }
function nextSunday() { return nextDayWithDow(0); }

// Format a Date as the quick-find lambda expects: YYYY-MM-DD.
function apiDate(d) {
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}-${mm}-${dd}`;
}

// Sort key for a mass time string (e.g. "09:30"). Falls back to a large
// value for anything unparseable so it sorts to the end instead of erroring.
function timeSortValue(time) {
  const match = /^(\d{1,2}):(\d{2})/.exec(time || '');
  if (!match) return Infinity;
  return Number(match[1]) * 60 + Number(match[2]);
}
function sortMassesByTime(masses) {
  return [...masses].sort((a, b) => timeSortValue(a.time) - timeSortValue(b.time));
}

// Merge a batch of newly-probed Masses into an existing list, keyed by time:
// two probes returning a Mass at the same time are treated as the same daily
// Mass, so instead of adding a duplicate we union their recurrence `days`
// (deduped via a Set, since the same day code shouldn't appear twice).
function mergeMassesByTime(existingMasses, newMasses) {
  const byTime = new Map(existingMasses.map((m) => [m.time, m]));
  for (const m of newMasses) {
    const existing = byTime.get(m.time);
    if (existing) {
      existing.days = [...new Set([...(existing.days || []), ...(m.days || [])])].sort((a, b) => a - b);
    } else {
      const clone = { ...m, days: [...new Set(m.days || [])].sort((a, b) => a - b) };
      existingMasses.push(clone);
      byTime.set(m.time, clone);
    }
  }
  return existingMasses;
}

function bboxFromRadius(lat, lon, radiusKm) {
  const latDelta = radiusKm / 111;
  const lonDelta = radiusKm / (111 * Math.cos(lat * Math.PI / 180));
  return [lon - lonDelta, lat - latDelta, lon + lonDelta, lat + latDelta].join(',');
}

// Photon ORs repeated `osm_tag` parameters.
const osmTags = (tags) => tags.map((t) => `&osm_tag=${t}`).join('');
const TEMPLE_TAGS = ['amenity:place_of_worship', 'building:church', 'building:chapel'];

async function photon(url) {
  try {
    const res = await fetchWithTimeout(url, 10000);
    if (!res.ok) return [];
    return (await res.json()).features || [];
  } catch (e) {
    return [];
  }
}

// By name; `here` restricts the search to 50 km around.
function discoverPlacesByName(q, here) {
  const around = here ? `&lat=${here.lat}&lon=${here.lon}&location_bias_scale=0.1&bbox=${bboxFromRadius(here.lat, here.lon, 50)}` : '';
  const tags = onlyTemples.value ? osmTags(TEMPLE_TAGS) : '';
  return photon(`https://photon.komoot.io/api/?q=${encodeURIComponent(q)}&limit=10${tags}${around}`);
}

function discoverPlaces({ lat, lon }) {
  const tags = osmTags(onlyTemples.value ? TEMPLE_TAGS : [...TEMPLE_TAGS, 'place:village']);
  return photon(`https://photon.komoot.io/reverse?lat=${lat}&lon=${lon}${tags}&radius=20&limit=50`);
}

// Calculate distance between two points in km (Haversine formula)
function calculateDistance(lat1, lon1, lat2, lon2) {
  const R = 6371; // Earth's radius in km
  const dLat = (lat2 - lat1) * Math.PI / 180;
  const dLon = (lon2 - lon1) * Math.PI / 180;
  const a = Math.sin(dLat/2) * Math.sin(dLat/2) +
    Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) *
    Math.sin(dLon/2) * Math.sin(dLon/2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1-a));
  return R * c;
}



function mapMassDays(days) {
  if (!days) return []
  const DAY_CODE_MAP = {
    0: "su", // Domingo
    1: "mo", // Lunes
    2: "tu", // Martes
    3: "we", // Miércoles
    4: "th", // Jueves
    5: "fr", // Viernes
    6: "sa", // Sábado
    7: "sa", // Vísperas (sábado tarde / vigilia)
    8: "sa", // Vísperas de festivo
    9: "su", // Festivo -> agrupado con "Domingos y festivos"
  };
  return [...new Set(days.map((d) => DAY_CODE_MAP[d]))];
}

// Format distance for display
function formatDistance(distance) {
  if (distance < 1) return `${Math.round(distance * 1000)} m`;
  return `${distance.toFixed(1)} km`;
}

// Check if a place is likely Catholic (or unknown religion)
function isCatholicPlace(tags) {
  // Exclude places where religion is explicitly not catholic
  const religion = tags.religion?.toLowerCase();
  const denomination = tags.denomination?.toLowerCase();

  // If religion is explicitly set to a non-Christian value, exclude
  if (religion && !['christian', 'catholic'].includes(religion)) {
    return false;
  }

  // If denomination is explicitly set to a non-Catholic Christian denomination, exclude
  if (denomination && !['catholic', 'roman_catholic', 'catholicism'].includes(denomination)) {
    // Allow if it's a generic Christian place without specific denomination
    if (['protestant', 'orthodox', 'anglican', 'baptist', 'lutheran', 'methodist', 'evangelical'].includes(denomination)) {
      return false;
    }
  }

  // Include by default (religion not set, or is catholic/christian)
  return true;
}

// Format discovered places with distance
function formatPlaces(elements) {
  const places = [];
  const userLat = nearby.value ? userLocation.value?.lat : undefined;
  const userLon = nearby.value ? userLocation.value?.lon : undefined;

  for (const el of elements || []) {
    let lat, lon, tags, name, addr;
    // Photon FeatureCollection response (only source after Overpass removal)
    if (el.geometry && el.geometry.coordinates) {
      lon = el.geometry.coordinates[0];
      lat = el.geometry.coordinates[1];
      tags = el.properties || {};
      name = tags.name || tags.name_en || tags.name_local || 'Sin nombre';
      addr = (tags.street || '') + (tags.locality ? ', ' + tags.locality : '') + (tags.city ? ', ' + tags.city : '') + (tags.postcode ? ' ' + tags.postcode : '');
    } else {
      continue;
    }

    // Filter out non-Catholic places
    if (!isCatholicPlace(tags)) {
      continue;
    }

    const distance = (userLat && userLon) ? calculateDistance(userLat, userLon, lat, lon) : null;

    places.push({
      id: generateId(),
      name: cleanPlaceName(name) || 'Sin nombre',
      geo: `${lat}, ${lon}`,
      lat: lat,
      lon: lon,
      isTemple: tags.osm_value === 'place_of_worship' || ['church', 'chapel', 'cathedral'].includes(tags.osm_value),
      matched: el.matched === true,
      distance: distance,
      events: [],
      address: addr || undefined,
    });
  }

  // Sort by distance (closest first)
  places.sort((a, b) => (a.distance || Infinity) - (b.distance || Infinity));

  return places;
}

// Search nearby parishes through our quick-find lambda, which proxies misas.org
// parishsearch (the direct endpoint sends no CORS headers, so the browser blocks
// it). The lambda returns the same data under { morg: { data: [...] } } and, like
// misas.org, only includes the Masses that HAPPEN on the requested `date` (each
// still tagged with its full recurrence `days`), so probing one date would miss
// the rest of the week. Probe a weekday, a Saturday and a Sunday, then merge the
// results per parish so the discovered schedule covers the whole week.
async function searchMisasAPI(lat, lon) {
  try {
    const base = `${LAMBDA_QUICK_FIND_URL}?lat=${lat}&lon=${lon}&radius=${SEARCH_RADIUS_M}`;

    const probeDates = [nextWeekday(), nextSaturday(), nextSunday()];
    const responses = await Promise.all(probeDates.map((date) =>
      fetchWithTimeout(`${base}&date=${encodeURIComponent(apiDate(date))}`, 5000)
        .then(async (res) => (res.ok ? res.json() : { morg: { data: [] } }))
        .catch(() => ({ morg: { data: [] } }))
    ));

    // Merge per parish id, unioning Masses by time so a Mass at the same time
    // on multiple probes is imported once with its recurrence days combined.
    const merged = new Map();
    for (const data of responses) {
      for (const parish of data?.morg?.data || []) {
        const entry = merged.get(parish.id) || { ...parish, mass: [] };
        mergeMassesByTime(entry.mass, parish.mass || []);
        merged.set(parish.id, entry);
      }
    }

    // Format places with events (parishes use parish.lat / parish.long)
    return [...merged.values()].map((parish) => {
      const parts = [parish.addr, parish.zip, parish.loc, parish.prov].filter(Boolean);
      const addr = parts.join(', ') || undefined;
      return {
        id: generateId(),
        name: cleanPlaceName(parish.name) || 'Sin nombre',
        geo: `${parish.lat}, ${parish.long}`,
        lat: parish.lat,
        lon: parish.long,
        isTemple: true, // misas.org only has Catholic parishes
        distance: userLocation.value ? calculateDistance(userLocation.value.lat, userLocation.value.lon, parish.lat, parish.long) : null,
        events: sortMassesByTime(parish.mass || []), // Events from the parish API, sorted by hour
        source: 'misas.org', // Mark source for merging
        misasId: String(parish.id),
        images: parish.pic ? [`https://misas.org/images/${parish.pic}`] : undefined,
        address: addr || undefined,
      };
    });
  } catch (err) {
    console.error('Failed to search parish API:', err);
    return []; // Return empty array on error, don't fail the whole discovery
  }
}

// Merge OSM places with misas.org places (50m proximity threshold)
function mergePlaces(osmPlaces, misasPlaces) {
  const merged = [...osmPlaces];
  const PROXIMITY_THRESHOLD = 0.05; // 50 meters in km

  for (const misasPlace of misasPlaces) {
    // Find OSM places within 50m of this misas.org place
    let matchFound = false;

    for (const osmPlace of merged) {
      const distance = calculateDistance(
        misasPlace.lat, misasPlace.lon,
        osmPlace.lat, osmPlace.lon
      );

      if (distance !== null && distance <= PROXIMITY_THRESHOLD) {
        // Merge: update OSM place with misas.org data
        if (misasPlace.name && misasPlace.name !== 'Sin nombre') {
          osmPlace.name = misasPlace.name; // Prefer misas.org name
        }
        if (misasPlace.events && misasPlace.events.length > 0) {
          osmPlace.events = misasPlace.events;
        }
        if (misasPlace.address) osmPlace.address = misasPlace.address;
        if (misasPlace.id) osmPlace.id = misasPlace.id;
        osmPlace.misasId = misasPlace.misasId;
        osmPlace.source = 'merged';
        osmPlace.isTemple = true;
        matchFound = true;
        break;
      }
    }

    // If no match found, add misas.org place to the list
    if (!matchFound) {
      merged.push(misasPlace);
    }
  }

  // Sort by distance again after merging
  merged.sort((a, b) => (a.distance || Infinity) - (b.distance || Infinity));

  return merged;
}

// Map API event to our event structure
function mapEvent(apiEvent, place) {
  return {
    // Stable id so the events list stays keyed for lib/patch.js (per-field
    // last-edit-wins) instead of degrading to a wholesale keyless replace when
    // autodiscovered events mix with hand-authored ones. Mirrors newEvent().
    id: generateId('evt'),
    type: 'mass',
    location: place.id,
    date: apiEvent.date || null,
    times: apiEvent.time || apiEvent.times || null,
    rrule: mapMassDays(apiEvent.days) || null,
    description: apiEvent.comments || '',
  };
}

async function findNearby(q) {
  if (!userLocation.value) userLocation.value = await getUserLocation();
  const here = userLocation.value;
  const [named, around, misas] = await Promise.all([
    q ? discoverPlacesByName(q, here) : [],
    discoverPlaces(here),
    searchMisasAPI(here.lat, here.lon),
  ]);
  // One entry per OSM object; the ones found by name go first.
  const unique = new Map();
  for (const el of [...named.map((f) => ({ ...f, matched: true })), ...around]) {
    const key = `${el.properties?.osm_type}${el.properties?.osm_id}`;
    if (!unique.has(key)) unique.set(key, el);
  }
  const places = mergePlaces(formatPlaces([...unique.values()]), misas);
  return q ? places.filter((p) => p.matched || foldText(`${p.name} ${p.address || ''}`).includes(foldText(q))) : places;
}

let latest = 0; // a slower, older search must not overwrite a newer one
async function search() {
  const run = ++latest;
  const q = query.value.trim();
  error.value = '';
  results.value = [];
  searched.value = false;
  isLoading.value = !!q || nearby.value;
  if (!isLoading.value) return;
  try {
    const found = nearby.value ? await findNearby(q) : formatPlaces(await discoverPlacesByName(q));
    if (run !== latest) return;
    results.value = found.filter((p) => !onlyTemples.value || p.isTemple);
    searched.value = true;
  } catch (err) {
    if (run === latest) error.value = err.message || String(err);
  } finally {
    if (run === latest) isLoading.value = false;
  }
}
watch([onlyTemples, nearby], search);

function cleanPlaceName(name){
  if (!name) return ''
  const str = name.replaceAll('Iglesia','').replaceAll('Parroquia','').replaceAll(' de ',' ')
  return str.charAt(0).toUpperCase() + str.slice(1);
}

async function selectPlace(place, withEvents = false) {
  // Remove from the results immediately for better perceived behaviour
  const idx = results.value.indexOf(place);
  if (idx !== -1) {
    results.value.splice(idx, 1);
  }

  // Fetch Wikimedia images near the place and merge with pre-existing images
  if (place.lat != null && place.lon != null) {
    try {
      const fetched = await fetchWikimediaImages(place.lat, place.lon);
      const existing = Array.isArray(place.images) ? place.images : [];
      place.images = existing.concat(fetched);
    } catch (e) {
      if (!Array.isArray(place.images)) place.images = [];
    }
  } else if (!Array.isArray(place.images)) {
    place.images = [];
  }

  props.list.push({
    id: place.id,
    name: place.name,
    geo: place.geo,
    images: place.images,
    address: place.address,
    misasId: place.misasId,
  });

  if (withEvents && place.events.length) {
    const eventsList = ensurePath(state.config, props.eventsPath, () => []);
    eventsList.push(...place.events.map((e) => mapEvent(e, place)));
  }
}
</script>

<template>
  <div class="modal-overlay" @click="emit('close')">
    <div class="modal-content" @click.stop>
      <div class="modal-header">
        <h3>Añadir lugar</h3>
        <button type="button" class="modal-close-btn" @click="emit('close')">✕</button>
      </div>

      <div class="modal-body">
        <div class="search-bar">
          <input v-model="query" type="search" placeholder="Buscar por nombre..." @keyup.enter="search" />
          <button type="button" class="secondary-btn" @click="search">Buscar</button>
        </div>
        <div class="toggles">
          <label class="toggle-row">
            <button type="button" class="toggle-switch" :class="{ active: onlyTemples }" role="switch" :aria-checked="onlyTemples" @click="onlyTemples = !onlyTemples">
              <span class="toggle-thumb"></span>
            </button>
            <span>Mostrar únicamente templos</span>
          </label>
          <label class="toggle-row">
            <button type="button" class="toggle-switch" :class="{ active: nearby }" role="switch" :aria-checked="nearby" @click="nearby = !nearby">
              <span class="toggle-thumb"></span>
            </button>
            <span>Buscar cercanos</span>
          </label>
        </div>

        <div v-if="isLoading" class="loading">
          <div class="spinner"></div>
          <p>Buscando...</p>
        </div>
        <div v-else-if="error" class="error">
          <p>{{ error }}</p>
          <button type="button" class="secondary-btn" @click="search">Reintentar</button>
        </div>
        <p v-else-if="searched && !results.length" class="info">No se encontraron resultados.</p>
        <p v-else-if="!searched" class="info">Escribe un nombre y pulsa «Buscar», o activa «Buscar cercanos».</p>

        <div v-else class="places-list">
          <div v-for="place in results" :key="place.id" class="place-item">
            <div class="place-info">
              <strong>
                <PeIcon v-if="place.isTemple" name="mdi:church" :size="16" />
                {{ place.name }}
                <span v-if="place.distance !== null" class="place-distance">- {{ formatDistance(place.distance) }}</span>
              </strong>
              <small v-if="place.address" class="place-address">{{ place.address }}</small>
              <!-- Show every event, labelled like the weekly list (recurrenceLabel) -->
              <div v-if="place.events.length" class="place-events">
                <small class="events-title">Horario de misas conocidas:</small>
                <ul>
                  <li v-for="(event, i) in place.events" :key="i">
                    <span>Misa: </span>
                    <span>{{ event.time }}</span>
                    <span class="event-rec">{{ recurrenceLabel(mapMassDays(event.days)) }}</span>
                  </li>
                </ul>
              </div>
            </div>
            <div class="place-actions">
              <button type="button" class="select-btn" @click="selectPlace(place)">Añadir</button>
              <button v-if="place.events.length" type="button" class="secondary-btn" @click="selectPlace(place, true)">Añadir con eventos</button>
            </div>
          </div>
        </div>

        <!-- Places the map does not know (a hall, a room...) -->
        <button type="button" class="manual-btn" @click="emit('manual', query.trim())">
          {{ query.trim() ? `Añadir «${query.trim()}» a mano` : 'Añadir un lugar a mano' }}
        </button>
      </div>
    </div>
  </div>
</template>

<style scoped>
.modal-overlay {
  position: fixed;
  top: 0;
  left: 0;
  right: 0;
  bottom: 0;
  background: rgba(0, 0, 0, 0.5);
  display: flex;
  align-items: stretch;
  justify-content: stretch;
  z-index: 1000;
  padding: 0;
}

.modal-content {
  background: var(--pe-panel, #fff);
  border-radius: 0;
  width: 100%;
  max-width: none;
  height: 100%;
  max-height: none;
  overflow-y: auto;
  padding: 20px;
  box-shadow: none;
  border: none;
}

.modal-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 10px;
  padding-bottom: 10px;
}

.modal-header h3 {
  margin: 0;
  font-size: 18px;
}

.modal-close-btn {
  background: none;
  border: none;
  font-size: 20px;
  cursor: pointer;
  padding: 5px;
  color: var(--pe-muted);
}

.modal-close-btn:hover {
  color: var(--pe-text);
}

.loading {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 12px;
  padding: 20px;
}

.spinner {
  width: 30px;
  height: 30px;
  border-radius: 50%;
  border: 3px solid var(--pe-border);
  border-top-color: var(--pe-accent);
  animation: spin 0.7s linear infinite;
}

@keyframes spin {
  to { transform: rotate(360deg); }
}

.error {
  color: var(--pe-danger);
  padding: 20px;
  text-align: center;
}

.places-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.info {
  font-size: 13px;
  color: var(--pe-muted);
  margin: 0 0 12px 0;
}

.place-item {
  display: flex;
  justify-content: space-between;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
  padding: 10px;
  border: 1px solid var(--pe-border);
  border-radius: var(--pe-radius-sm);
  background: var(--pe-panel);
}

.place-info {
  display: flex;
  flex-direction: column;
  min-width: 0;
}

.place-info strong {
  font-size: 14px;
}

.place-type, .place-geo {
  font-size: 11px;
  color: var(--pe-muted);
}

.select-btn {
  padding: 6px 12px;
  border-radius: var(--pe-radius-sm);
  border: 1px solid var(--pe-accent);
  background: var(--pe-accent);
  color: white;
  cursor: pointer;
  font-size: 12px;
  font-weight: 600;
}

.select-btn:hover {
  background: var(--pe-accent-hover);
}


.search-bar { display: flex; gap: 6px; }
.search-bar input {
  flex: 1;
  min-width: 0;
  padding: 6px 8px;
  font-size: 13px;
  color: var(--pe-text);
  background: var(--pe-panel);
  border: 1px solid var(--pe-border);
  border-radius: var(--pe-radius-sm);
}
.secondary-btn {
  padding: 6px 12px;
  border: 1px solid var(--pe-accent);
  border-radius: var(--pe-radius-sm);
  background: var(--pe-accent-soft);
  color: var(--pe-accent);
  font-weight: 600;
  font-size: 12px;
  cursor: pointer;
}
.toggles { display: flex; flex-wrap: wrap; gap: 10px 20px; margin: 12px 0; font-size: 13px; }
.place-actions { display: flex; flex-wrap: wrap; justify-content: flex-end; gap: 6px; flex-shrink: 0; }
.place-address { color: var(--pe-muted); font-size: 11px; margin-top: 2px; }
.manual-btn {
  display: block;
  margin: 16px auto 0;
  padding: 6px 2px;
  border: none;
  background: transparent;
  color: var(--pe-accent);
  font-size: 13px;
  font-weight: 600;
  cursor: pointer;
}
.manual-btn:hover { text-decoration: underline; }

/* ---- toggle switch (same control as ScalarInput boolean fields) ---- */
.toggle-row {
  display: inline-flex;
  align-items: center;
  gap: 10px;
  font-weight: 400;
  cursor: pointer;
}
.toggle-switch {
  position: relative;
  width: 44px;
  height: 24px;
  border-radius: 12px;
  border: 1px solid var(--pe-border-strong);
  background: var(--pe-border);
  cursor: pointer;
  padding: 0;
  transition: background var(--pe-transition), border-color var(--pe-transition);
  flex-shrink: 0;
}
.toggle-switch.active {
  background: var(--pe-accent);
  border-color: var(--pe-accent);
}
.toggle-thumb {
  position: absolute;
  top: 2px;
  left: 2px;
  width: 18px;
  height: 18px;
  border-radius: 50%;
  background: #fff;
  box-shadow: 0 1px 3px rgba(0,0,0,0.2);
  transition: transform var(--pe-transition);
}
.toggle-switch.active .toggle-thumb {
  transform: translateX(20px);
}

.place-events {
  font-size: 11px;
  color: var(--pe-muted);
}

.events-title {
  font-weight: 600;
  color: var(--pe-text);
  display: block;
  margin-bottom: 2px;
}

.place-events ul {
  margin: 2px 0 0 0;
  padding-left: 16px;
  list-style-type: disc;
}

.place-events li {
  display: flex;
  align-items: center;
  gap: 8px;
  line-height: 1.4;
  margin-bottom: 1px;
}

/* Recurrence badge, same look as the weekly grid's `.event-rec` */
.event-rec {
  font-size: 10px;
  font-weight: 600;
  color: var(--pe-accent);
  padding: 2px 6px;
  border-radius: 999px;
  background: var(--pe-accent-soft);
  white-space: nowrap;
}
</style>
