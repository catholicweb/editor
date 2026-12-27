<script setup>
// Warning about misas.org. `show="events"`: where its times differ from what the editor has
// now. `show="places"`: which places could not be checked.
import { computed, ref, onMounted } from 'vue';
import { state } from '../lib/store.js';
import { previewOrigin } from '../lib/preview-url.js';
import { compareWithMisas } from '../lib/misas-compare.js';
import { loadMisasCheck } from '../lib/misas-fill.js';
import MisasPicker from './MisasPicker.vue';

defineProps({ show: { type: String, required: true } });

const check = ref(null);
const siteUrl = computed(() => previewOrigin(state.config, state.slug));

onMounted(async () => {
  check.value = await loadMisasCheck(state.config, state.slug);
});

// Without a published check the unidentified places are still worth showing.
const result = computed(() => compareWithMisas(state.config, check.value || { week: [], places: [] }));

const picking = ref(null); // the place whose parish is being chosen
const placeNamed = (name) => state.config.info.places.find((p) => p?.name === name);

const WEEKDAYS = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado'];
const dayName = (date) => `${WEEKDAYS[new Date(date).getUTCDay()]} ${Number(date.slice(8))}`;
const times = (t) => t.join(', ') || 'sin misa';

function mailto(place) {
  const body = [
    'Buenos días:',
    '',
    `El horario de ${place.name}${place.address ? `, ${place.address}` : ''}${place.misasUri ? ` (ref. ${place.misasUri})` : ''}, no está actualizado.`,
    '',
    ...place.diffs.map((d) => `${dayName(d.date)}: aparece ${times(d.misas)}; lo correcto es ${times(d.web)}`),
    '',
    `Más información: ${siteUrl.value}`,
    '',
    'Un saludo,',
  ].join('\r\n');
  return `mailto:?subject=${encodeURIComponent(`Corrección de horario: ${place.name}`)}&body=${encodeURIComponent(body)}`;
}
</script>

<template>
  <div v-if="result" class="misas">
    <details v-if="show === 'events' && result.different.length" class="warn">
      <summary>Datos distintos a misas.org ({{ result.different.length }})</summary>
      <p class="muted">Semana del {{ check.week[0] }} al {{ check.week[check.week.length - 1] }}. misas.org leído el {{ check.checkedAt }}.</p>
      <div v-for="p in result.different" :key="p.name">
        <strong>{{ p.name }}</strong>
        <ul>
          <li v-for="d in p.diffs" :key="d.date">{{ dayName(d.date) }}: aquí {{ times(d.web) }}; en misas.org {{ times(d.misas) }}</li>
        </ul>
        <a :href="mailto(p)">misas.org está mal: avisarles</a>
      </div>
    </details>
    <template v-if="show === 'places'">
      <div v-for="name in result.unmatched" :key="name" class="fix">
        <span>{{ name }}: no identificado en misas.org</span>
        <button type="button" @click="picking = placeNamed(name)">Elegir</button>
      </div>
      <p v-if="result.noGeo.length" class="muted">Sin coordenadas, no se comprueban: {{ result.noGeo.join(', ') }}.</p>
      <p v-if="result.noMasses.length" class="muted">Sin misas en el calendario, no se comprueban: {{ result.noMasses.join(', ') }}.</p>
      <p v-if="result.pending.length" class="muted">Se comprobarán en la próxima publicación: {{ result.pending.join(', ') }}.</p>
    </template>
    <MisasPicker v-if="picking" :place="picking" @close="picking = null" />
  </div>
</template>

<style scoped>
.misas { display: flex; flex-direction: column; gap: 6px; font-size: 13px; color: var(--pe-text); }
.misas p { margin: 0; }
.warn { border: 1px solid var(--pe-danger); background: var(--pe-danger-soft); border-radius: var(--pe-radius); padding: 10px 12px; }
.warn summary { cursor: pointer; font-weight: 600; }
.warn ul { margin: 4px 0; padding-left: 18px; }
.muted { color: var(--pe-muted); font-size: 12px; }
.fix { display: flex; align-items: center; justify-content: space-between; gap: 8px; border: 1px solid var(--pe-danger); background: var(--pe-danger-soft); border-radius: var(--pe-radius); padding: 6px 10px; }
.fix button { font: inherit; padding: 4px 10px; border: 1px solid var(--pe-border); border-radius: var(--pe-radius-sm); background: var(--pe-panel); color: var(--pe-text); cursor: pointer; }
</style>
