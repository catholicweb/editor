<script setup>
// Warning above the places list: where misas.org differs from what the editor has now,
// and which places could not be checked.
import { computed, ref, onMounted } from 'vue';
import { state } from '../lib/store.js';
import { previewOrigin } from '../lib/preview-url.js';
import { compareWithMisas } from '../lib/misas-compare.js';

const check = ref(null);
const siteUrl = computed(() => previewOrigin(state.config, state.slug));

onMounted(async () => {
  try {
    const res = await fetch(`${siteUrl.value}/misas-check.json`, { cache: 'no-cache' });
    const data = res.ok ? await res.json() : null;
    if (data?.ok && Array.isArray(data.week)) check.value = data;
  } catch {
    /* no published check: show nothing */
  }
});

const result = computed(() => (check.value ? compareWithMisas(state.config, check.value) : null));

const WEEKDAYS = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado'];
const dayName = (date) => `${WEEKDAYS[new Date(date).getUTCDay()]} ${Number(date.slice(8))}`;
const times = (t) => t.join(', ') || 'sin misa';

function mailto(place) {
  const body = [
    'Buenos días:',
    '',
    `El horario de ${place.name}${place.address ? `, ${place.address}` : ''} (id ${place.misasId}), no está actualizado.`,
    '',
    ...place.diffs.map((d) => `${dayName(d.date)}: aparece ${times(d.misas)}; lo correcto es ${times(d.web)}`),
    '',
    `Más información: ${siteUrl.value}`,
    '',
    'Un saludo,',
  ].join('\r\n');
  return `mailto:?subject=${encodeURIComponent(`Corrección de horario: ${place.name}`)}&body=${encodeURIComponent(body)}`;
}

function saveIds() {
  for (const { place, misasId } of result.value.ids) place.misasId = misasId;
}
</script>

<template>
  <div v-if="result" class="misas">
    <details v-if="result.different.length" class="warn">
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
    <p v-if="result.unmatched.length" class="muted">No identificados en misas.org: {{ result.unmatched.join(', ') }}.</p>
    <p v-if="result.noGeo.length" class="muted">Sin coordenadas, no se comprueban: {{ result.noGeo.join(', ') }}.</p>
    <p v-if="result.noMasses.length" class="muted">Sin misas en el calendario, no se comprueban: {{ result.noMasses.join(', ') }}.</p>
    <p v-if="result.pending.length" class="muted">Se comprobarán en la próxima publicación: {{ result.pending.join(', ') }}.</p>
    <button v-if="result.ids.length" type="button" @click="saveIds">Guardar identificadores de misas.org ({{ result.ids.length }})</button>
  </div>
</template>

<style scoped>
.misas { display: flex; flex-direction: column; gap: 6px; font-size: 13px; color: var(--pe-text); }
.misas p { margin: 0; }
.warn { border: 1px solid var(--pe-danger); background: var(--pe-danger-soft); border-radius: var(--pe-radius); padding: 10px 12px; }
.warn summary { cursor: pointer; font-weight: 600; }
.warn ul { margin: 4px 0; padding-left: 18px; }
.muted { color: var(--pe-muted); font-size: 12px; }
button { align-self: flex-start; font: inherit; padding: 6px 10px; border: 1px solid var(--pe-border); border-radius: var(--pe-radius-sm); background: var(--pe-panel); color: var(--pe-text); cursor: pointer; }
</style>
