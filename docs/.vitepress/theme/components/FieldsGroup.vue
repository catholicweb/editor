<script setup>
import { computed, ref, watch } from 'vue';
import FieldRenderer from './FieldRenderer.vue';
import AutoPages from './AutoPages.vue';
import { isVisible } from '../lib/showif.js';
import { isCollapsedAdvanced } from '../lib/advanced.js';

const props = defineProps({
  fields: { type: Array, default: () => [] },
  container: { type: Object, required: true },
});

// `hidden` fields never render; `showif` fields render only while their
// condition holds for the sibling values in `container` (see lib/showif.js).
const available = computed(() => props.fields.filter((f) => !f.hidden && isVisible(f, props.container)));

const showAll = ref(false);
watch(() => props.fields, () => { showAll.value = false; });

const collapsible = computed(() => available.value.filter((f) => isCollapsedAdvanced(f, props.container)));
const visible = computed(() =>
  showAll.value ? available.value : available.value.filter((f) => !collapsible.value.includes(f))
);
</script>

<template>
  <div class="fields-group">
    <template v-for="f in visible" :key="f.name">
      <!-- Display only: bypasses FieldRenderer so nothing is written to the data. -->
      <AutoPages v-if="f.type === 'auto-pages'" />
      <FieldRenderer v-else :field="f" :container="container" :key-name="f.name" />
    </template>
    <button
      v-if="collapsible.length"
      type="button"
      class="more-options"
      :aria-expanded="showAll"
      @click="showAll = !showAll"
    >
      {{ showAll ? 'Mostrar menos opciones' : 'Mostrar más opciones' }}
    </button>
  </div>
</template>

<style scoped>
.more-options {
  align-self: flex-start;
  border: none;
  background: transparent;
  color: var(--pe-accent);
  font-size: 13px;
  font-weight: 600;
  cursor: pointer;
  padding: 6px 2px;
}
.more-options:hover { text-decoration: underline; }
.fields-group {
  display: flex;
  flex-direction: column;
  gap: 18px;
}
.advanced {
  border: 1px dashed var(--pe-border-strong);
  border-radius: var(--pe-radius);
  padding: 12px 14px;
  display: flex;
  flex-direction: column;
}
.advanced > summary {
  cursor: pointer;
  font-size: 12px;
  color: var(--pe-muted);
  list-style: none;
  display: flex;
  align-items: center;
  gap: 6px;
}
.advanced > summary::before {
  content: '▸';
  font-size: 9px;
  transition: transform var(--pe-transition);
}
.advanced[open] > summary::before {
  transform: rotate(90deg);
}
.advanced > summary::-webkit-details-marker {
  display: none;
}
.advanced > *:not(summary) {
  margin-top: 12px;
}
</style>
