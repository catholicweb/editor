<script setup>
// Pick by hand the misas.org parish of a place: the ones around it, nearest first.
import { ref, onMounted } from 'vue';

const props = defineProps({ place: { type: Object, required: true } });
const emit = defineEmits(['close']);

// Same quick-find proxy as PlacesAutodiscover: it only returns parishes with Mass on the
// requested date, so a whole week is asked for.
const API = 'https://5ejmibz3st5c2bwdloszdeck3u0qauwt.lambda-url.eu-west-1.on.aws/quick-find';

const radius = ref(5000);
const loading = ref(false);
const error = ref('');
const parishes = ref([]);

const [lat, lon] = String(props.place.geo).split(',').map((s) => parseFloat(s));

function meters(a, b) {
  const rad = Math.PI / 180;
  const x = (Number(b) - lon) * rad * Math.cos(((lat + Number(a)) / 2) * rad);
  const y = (Number(a) - lat) * rad;
  return Math.hypot(x, y) * 6371000;
}
const distance = (m) => (m < 1000 ? `${Math.round(m)} m` : `${(m / 1000).toFixed(1).replace('.', ',')} km`);

async function fetchDay(offset) {
  const date = new Date(Date.now() + offset * 86400000).toISOString().slice(0, 10);
  const res = await fetch(`${API}?lat=${lat}&lon=${lon}&radius=${radius.value}&date=${date}`, { signal: AbortSignal.timeout(10000) });
  if (!res.ok) throw new Error(`misas.org ${res.status}`);
  return { date, data: (await res.json())?.morg?.data || [] };
}

async function search() {
  loading.value = true;
  error.value = '';
  try {
    const days = await Promise.all([1, 2, 3, 4, 5, 6, 7].map(fetchDay));
    const found = new Map();
    for (const { date, data } of days) {
      const sunday = new Date(date).getUTCDay() === 0;
      for (const p of data) {
        const entry = found.get(p.id) || { id: p.id, name: p.name, addr: p.addr, meters: meters(p.lat, p.long), sunday: [] };
        if (sunday) entry.sunday = (p.mass || []).map((m) => String(m.time).slice(0, 5));
        found.set(p.id, entry);
      }
    }
    parishes.value = [...found.values()].sort((a, b) => a.meters - b.meters);
  } catch {
    error.value = 'No se ha podido consultar misas.org. Inténtalo de nuevo.';
  } finally {
    loading.value = false;
  }
}

function wider() {
  radius.value = 30000;
  search();
}

function pick(parish) {
  props.place.misasId = String(parish.id);
  emit('close');
}

onMounted(search);
</script>

<template>
  <div class="overlay" @click.self="emit('close')">
    <div class="panel" role="dialog" :aria-label="`Elegir en misas.org: ${place.name}`">
      <header>
        <strong>{{ place.name }} en misas.org</strong>
        <button type="button" aria-label="Cerrar" @click="emit('close')">✕</button>
      </header>
      <p v-if="loading" class="muted">Buscando…</p>
      <p v-else-if="error" class="muted">{{ error }} <button type="button" @click="search">Reintentar</button></p>
      <template v-else>
        <p v-if="!parishes.length" class="muted">No hay templos con misa esta semana en esta zona.</p>
        <button v-for="p in parishes" :key="p.id" type="button" class="item" @click="pick(p)">
          <strong>{{ p.name }}</strong>
          <span class="muted">{{ distance(p.meters) }} · {{ p.addr }}</span>
          <span v-if="p.sunday.length" class="muted">Domingo: {{ p.sunday.join(', ') }}</span>
        </button>
        <button v-if="radius < 30000" type="button" @click="wider">Buscar más lejos</button>
      </template>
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
