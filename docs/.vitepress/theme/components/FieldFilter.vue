<script setup>
// «Show only places that differ on: …». Several fields are an OR. Empty = no filter.
import { FIELDS } from '../lib/compare.js';

const props = defineProps({ modelValue: { type: Array, required: true } });
const emit = defineEmits(['update:modelValue']);
const toggle = (key) => emit('update:modelValue', props.modelValue.includes(key) ? props.modelValue.filter((k) => k !== key) : [...props.modelValue, key]);
</script>

<template>
  <div class="field-filter" role="group" aria-label="Mostrar solo diferencias en">
    <span class="muted">Mostrar solo diferencias en:</span>
    <button v-for="[key, label] in FIELDS" :key="key" type="button" class="chip" :class="{ on: modelValue.includes(key) }" :aria-pressed="modelValue.includes(key)" @click="toggle(key)">{{ label }}</button>
    <button v-if="modelValue.length" type="button" class="chip" @click="emit('update:modelValue', [])">Quitar filtro</button>
  </div>
</template>

<style scoped>
.field-filter { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; margin: 8px 0 2px; font-size: 13px; }
.muted { color: var(--pe-muted); font-size: 12px; }
.chip { font: inherit; font-size: 12px; padding: 2px 10px; border: 1px solid var(--pe-border); border-radius: 999px; background: var(--pe-panel); color: var(--pe-text); cursor: pointer; }
.chip.on { background: var(--pe-text); color: var(--pe-panel); border-color: var(--pe-text); }
</style>
