<script setup>
// Popup to pick by hand the church of a place, on misas.org or Google Maps.
defineProps({
  title: { type: String, required: true },
  subtitle: { type: String, default: '' },
  items: { type: Array, required: true }, // [{ key, name, detail }]
  loading: Boolean,
  error: { type: String, default: '' },
  hasMore: Boolean,
});
const emit = defineEmits(['pick', 'more', 'close']);
</script>

<template>
  <div class="overlay" @click.self="emit('close')">
    <div class="panel" role="dialog" :aria-label="title">
      <header>
        <div><strong>{{ title }}</strong><p class="muted">{{ subtitle }}</p></div>
        <button type="button" aria-label="Cerrar" @click="emit('close')">✕</button>
      </header>
      <button v-for="i in items" :key="i.key" type="button" class="item" @click="emit('pick', i.key)">
        <strong>{{ i.name }}</strong>
        <span class="muted">{{ i.detail }}</span>
      </button>
      <p v-if="loading" class="muted">Buscando…</p>
      <p v-else-if="error" class="muted">{{ error }} <button type="button" @click="emit('more')">Reintentar</button></p>
      <p v-else-if="!items.length" class="muted">No hay templos en esta zona.</p>
      <button v-else-if="hasMore" type="button" @click="emit('more')">Ver más</button>
    </div>
  </div>
</template>

<style scoped>
.overlay { position: fixed; inset: 0; z-index: 1000; display: flex; align-items: center; justify-content: center; background: rgba(0, 0, 0, 0.5); }
.panel { display: flex; flex-direction: column; gap: 8px; width: min(92vw, 480px); max-height: 85vh; overflow-y: auto; padding: 16px; background: var(--pe-panel); color: var(--pe-text); border-radius: var(--pe-radius); }
header { display: flex; justify-content: space-between; align-items: flex-start; gap: 8px; }
button { font: inherit; padding: 6px 10px; border: 1px solid var(--pe-border); border-radius: var(--pe-radius-sm); background: var(--pe-panel); color: var(--pe-text); cursor: pointer; }
.item { display: flex; flex-direction: column; flex-shrink: 0; text-align: left; }
.item:hover { background: var(--pe-hover); }
.muted { margin: 0; color: var(--pe-muted); font-size: 12px; }
</style>
