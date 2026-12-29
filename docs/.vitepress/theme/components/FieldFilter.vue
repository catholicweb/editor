<script setup>
// «Show only the differences on: …». Several fields show whatever differs on any of them. Empty = all.
import { FIELDS } from '../lib/compare.js';
import { onlyFields } from '../lib/field-filter.js';

const toggle = (key) => {
  onlyFields.value = onlyFields.value.includes(key) ? onlyFields.value.filter((k) => k !== key) : [...onlyFields.value, key];
};
</script>

<template>
  <div class="field-filter" role="group" aria-label="Mostrar solo diferencias en">
    <span class="muted">Mostrar solo diferencias en:</span>
    <button v-for="[key, label] in FIELDS" :key="key" type="button" class="chip" :class="{ on: onlyFields.includes(key) }" :aria-pressed="onlyFields.includes(key)" @click="toggle(key)">{{ label }}</button>
    <button v-if="onlyFields.length" type="button" class="chip" @click="onlyFields = []">Mostrar todos</button>
  </div>
</template>

<style scoped>
.field-filter { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; margin: 8px 0 2px; font-size: 13px; }
.muted { color: var(--pe-muted); font-size: 12px; }
.chip { font: inherit; font-size: 12px; padding: 2px 10px; border: 1px solid var(--pe-border); border-radius: 999px; background: var(--pe-panel); color: var(--pe-text); cursor: pointer; }
.chip.on { background: var(--pe-text); color: var(--pe-panel); border-color: var(--pe-text); }
</style>
