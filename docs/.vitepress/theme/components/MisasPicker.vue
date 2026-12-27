<script setup>
// Pick by hand the misas.org church of a place: the ones around it, nearest first.
import { ref, onMounted } from 'vue';
import { state } from '../lib/store.js';
import { searchParishes, getParish, parishContacts, meters } from '../lib/misas-api.js';

const props = defineProps({ place: { type: Object, required: true } });
const emit = defineEmits(['close']);

const loading = ref(false);
const error = ref('');
const parishes = ref([]);
const offset = ref(0);
const total = ref(0);

const [lat, lon] = String(props.place.geo).split(',').map((s) => parseFloat(s));
const distance = (p) => {
  const m = meters({ lat, lon }, { lat: Number(p.lat), lon: Number(p.long) });
  return m < 1000 ? `${Math.round(m)} m` : `${(m / 1000).toFixed(1).replace('.', ',')} km`;
};

async function more() {
  loading.value = true;
  error.value = '';
  try {
    const page = await searchParishes(state.apiBase, lat, lon, offset.value);
    parishes.value.push(...page.parishes);
    offset.value = page.offset;
    total.value = page.count;
  } catch {
    error.value = 'No se ha podido consultar misas.org. Inténtalo de nuevo.';
  } finally {
    loading.value = false;
  }
}

async function pick(parish) {
  const place = props.place;
  place.misasUri = parish.uri;
  emit('close');
  try {
    const social = parishContacts(await getParish(state.apiBase, parish.uri));
    if (!place.social?.length && social.length) place.social = social;
  } catch { /* the contacts are optional */ }
}

onMounted(more);
</script>

<template>
  <div class="overlay" @click.self="emit('close')">
    <div class="panel" role="dialog" :aria-label="`Elegir en misas.org: ${place.name}`">
      <header>
        <strong>{{ place.name }} en misas.org</strong>
        <button type="button" aria-label="Cerrar" @click="emit('close')">✕</button>
      </header>
      <button v-for="p in parishes" :key="p.uri" type="button" class="item" @click="pick(p)">
        <strong>{{ p.name }}</strong>
        <span class="muted">{{ distance(p) }} · {{ p.addr }}, {{ p.loc }}</span>
      </button>
      <p v-if="loading" class="muted">Buscando…</p>
      <p v-else-if="error" class="muted">{{ error }} <button type="button" @click="more">Reintentar</button></p>
      <p v-else-if="!parishes.length" class="muted">No hay templos en esta zona.</p>
      <button v-else-if="offset < total" type="button" @click="more">Ver más</button>
    </div>
  </div>
</template>

<style scoped>
.overlay { position: fixed; inset: 0; z-index: 1000; display: flex; align-items: center; justify-content: center; background: rgba(0, 0, 0, 0.5); }
.panel { display: flex; flex-direction: column; gap: 8px; width: min(92vw, 480px); max-height: 85vh; overflow-y: auto; padding: 16px; background: var(--pe-panel); color: var(--pe-text); border-radius: var(--pe-radius); }
header { display: flex; justify-content: space-between; gap: 8px; }
button { font: inherit; padding: 6px 10px; border: 1px solid var(--pe-border); border-radius: var(--pe-radius-sm); background: var(--pe-panel); color: var(--pe-text); cursor: pointer; }
.item { display: flex; flex-direction: column; flex-shrink: 0; text-align: left; }
.item:hover { background: var(--pe-hover); }
.muted { margin: 0; color: var(--pe-muted); font-size: 12px; }
</style>
