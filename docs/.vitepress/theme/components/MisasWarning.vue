<script setup>
// Warning about misas.org. `show="events"`: where its weekly times differ from what the editor
// has now, with a way to fix either side. `show="places"`: which places could not be checked.
import { computed, ref, onMounted } from 'vue';
import { state } from '../lib/store.js';
import { generateId } from '../lib/calendar.js';
import { previewOrigin } from '../lib/preview-url.js';
import { compareWithMisas, eventKind } from '../lib/misas-compare.js';
import { groupDiffs, planFix, applyFix } from '../lib/misas-week.js';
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
    `El horario semanal de ${what} de ${place.name}${place.address ? `, ${place.address}` : ''}${place.misasUri ? ` (ref. ${place.misasUri})` : ''} no está actualizado.`,
    '',
    ...groupDiffs(place.diffs, place.kind).map((g) => `${g.label}: aparece ${g.misas}; lo correcto es ${g.web}`),
    '',
    `Más información: ${siteUrl.value}`,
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
      <div v-for="name in result.unmatched" :key="name" class="fix">
        <span>{{ name }}: no identificado en misas.org</span>
        <button type="button" class="btn" @click="picking = placeNamed(name)">Elegir</button>
      </div>
      <p v-if="result.noGeo.length" class="muted">Sin coordenadas, no se comprueban: {{ result.noGeo.join(', ') }}.</p>
      <p v-if="result.noMasses.length" class="muted">Sin misas ni adoración en el calendario, no se comprueban: {{ result.noMasses.join(', ') }}.</p>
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
.place { margin-top: 10px; }
.actions { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 6px; }
.btn { font: inherit; padding: 6px 12px; border: 1px solid var(--pe-border); border-radius: var(--pe-radius-sm); background: var(--pe-panel); color: var(--pe-text); text-decoration: none; cursor: pointer; }
.muted { color: var(--pe-muted); font-size: 12px; }
.fix { display: flex; align-items: center; justify-content: space-between; gap: 8px; border: 1px solid var(--pe-danger); background: var(--pe-danger-soft); border-radius: var(--pe-radius); padding: 6px 10px; }
</style>
