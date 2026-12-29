<script setup>
// Quick popup to edit a single field of a place, from one line of the Google Maps / misas.org
// comparison. Nothing is written until «Guardar».
import { ref, onMounted } from 'vue';
import { point } from '../lib/compare.js';
import { currentValue, applyValue } from '../lib/place-fields.js';

const props = defineProps({
  place: { type: Object, required: true },
  row: { type: Object, required: true }, // a row of lib/compare.js: { key, label, there, ... }
  site: { type: String, required: true }, // «Google Maps», «misas.org»
  prefill: Boolean, // start from what the site says, instead of from what we have
});
const emit = defineEmits(['close']);

const text = ref(props.prefill ? props.row.there : currentValue(props.place, props.row.key));
const error = ref('');
const input = ref(null);
onMounted(() => { input.value?.focus(); input.value?.select(); });

function save() {
  const value = text.value.trim();
  if (props.row.key === 'geo' && value && !point(value)) {
    error.value = 'Escribe las coordenadas así: 42.801941, -1.645660';
    return;
  }
  applyValue(props.place, props.row.key, value);
  emit('close');
}
</script>

<template>
  <div class="overlay" @click.self="emit('close')" @keydown.esc="emit('close')">
    <div class="panel" role="dialog" :aria-label="`${row.label}: ${place.name}`">
      <header>
        <div><strong>{{ row.label }}</strong><p class="muted">{{ place.name }}</p></div>
        <button type="button" aria-label="Cerrar" @click="emit('close')">✕</button>
      </header>
      <input ref="input" v-model="text" type="text" :aria-label="row.label" @keydown.enter.prevent="save" />
      <p class="muted">En {{ site }}: {{ row.there || 'nada' }}<template v-if="prefill"> (copiado aquí; puedes cambiarlo)</template></p>
      <p v-if="error" class="muted" role="alert">{{ error }}</p>
      <div class="actions">
        <button type="button" @click="save">Guardar</button>
        <button type="button" @click="emit('close')">Cancelar</button>
      </div>
    </div>
  </div>
</template>

<style scoped>
.overlay { position: fixed; inset: 0; z-index: 1000; display: flex; align-items: center; justify-content: center; background: rgba(0, 0, 0, 0.5); }
.panel { display: flex; flex-direction: column; gap: 8px; width: min(92vw, 420px); padding: 16px; background: var(--pe-panel); color: var(--pe-text); border-radius: var(--pe-radius); }
header { display: flex; justify-content: space-between; align-items: flex-start; gap: 8px; }
button { font: inherit; padding: 6px 12px; border: 1px solid var(--pe-border); border-radius: var(--pe-radius-sm); background: var(--pe-panel); color: var(--pe-text); cursor: pointer; }
input { display: block; box-sizing: border-box; width: 100%; font: inherit; padding: 6px 10px; border: 1px solid var(--pe-border); border-radius: var(--pe-radius-sm); background: var(--pe-panel); color: var(--pe-text); }
.actions { display: flex; gap: 8px; }
.muted { margin: 0; color: var(--pe-muted); font-size: 12px; }
</style>
