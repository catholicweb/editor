<script setup>
// Pick by hand the misas.org church of a place: the ones around it, nearest first.
import { ref, onMounted } from 'vue';
import { state } from '../lib/store.js';
import { searchParishes, getParish, meters } from '../lib/misas-api.js';
import { parseMisasLink } from '../lib/map-links.js';
import PlacePicker from './PlacePicker.vue';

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

const found = ref([]);
const pasting = ref(false);
const pasteError = ref('');

async function paste(text) {
  found.value = [];
  pasteError.value = '';
  const uri = parseMisasLink(text);
  if (!uri) {
    pasteError.value = 'Pega el enlace de la ficha en misas.org (https://misas.org/p/…).';
    return;
  }
  pasting.value = true;
  try {
    const parish = await getParish(state.apiBase, uri);
    found.value = [{ key: uri, name: parish.name || uri, detail: typeof parish.address === 'string' ? parish.address : '' }];
  } catch {
    pasteError.value = 'No se ha encontrado esa ficha en misas.org.';
  } finally {
    pasting.value = false;
  }
}

async function more() {
  // Without coordinates there is nothing around to list: only the pasted link.
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return;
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

function pick(uri) {
  props.place.misasUri = uri;
  emit('close');
}

onMounted(more);
</script>

<template>
  <PlacePicker :title="`${place.name} en misas.org`" :subtitle="place.address || place.geo"
    :found="found" :pasting="pasting" :paste-error="pasteError" search-url="https://misas.org" @paste="paste"
    :items="parishes.map((p) => ({ key: p.uri, name: p.name, detail: `${distance(p)} · ${p.addr}, ${p.loc}` }))"
    :loading="loading" :error="error" :has-more="offset < total" @pick="pick" @more="more" @close="emit('close')" />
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
