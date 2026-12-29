<script setup>
// Popup to pick by hand the church of a place, on misas.org or Google Maps.
import { ref } from 'vue';

const props = defineProps({
  title: { type: String, required: true },
  subtitle: { type: String, default: '' },
  items: { type: Array, required: true }, // [{ key, name, detail }]
  loading: Boolean,
  error: { type: String, default: '' },
  hasMore: Boolean,
  found: { type: Array, default: () => [] }, // what the pasted link points to
  pasting: Boolean,
  pasteError: { type: String, default: '' },
  searchUrl: { type: String, required: true },
  query: { type: String, default: null }, // shows a search bar, starting with this text
});
const emit = defineEmits(['pick', 'more', 'close', 'paste', 'search']);
const text = ref(props.query || '');
const link = ref('');
const send = () => { if (link.value.trim()) emit('paste', link.value.trim()); };
</script>

<template>
  <div class="overlay" @click.self="emit('close')">
    <div class="panel" role="dialog" :aria-label="title">
      <header>
        <div><strong>{{ title }}</strong><p class="muted">{{ subtitle }}</p></div>
        <button type="button" aria-label="Cerrar" @click="emit('close')">✕</button>
      </header>
      <div v-if="query !== null" class="search">
        <input v-model="text" type="search" aria-label="Buscar" @keydown.enter.prevent="emit('search', text)" />
        <button type="button" @click="emit('search', text)">Buscar</button>
      </div>
      <button v-for="i in items" :key="i.key" type="button" class="item" @click="emit('pick', i.key)">
        <strong>{{ i.name }}</strong>
        <span class="muted">{{ i.detail }}</span>
      </button>
      <p v-if="loading" class="muted">Buscando…</p>
      <p v-else-if="error" class="muted">{{ error }} <button type="button" @click="emit('more')">Reintentar</button></p>
      <p v-else-if="!items.length" class="muted">No hay resultados cercanos.</p>
      <button v-else-if="hasMore" type="button" @click="emit('more')">Ver más</button>
      <div class="paste">
        <label>¿No encuentras el sitio que buscas? Pega aquí su URL
          <input v-model="link" type="text" inputmode="url" placeholder="https://…" @keydown.enter.prevent="send" />
        </label>
        <div class="row">
          <button type="button" :disabled="pasting || !link.trim()" @click="send">Buscar enlace</button>
          <a :href="searchUrl" target="_blank" rel="noopener">Buscarlo a mano</a>
        </div>
        <p v-if="pasting" class="muted">Comprobando…</p>
        <p v-else-if="pasteError" class="muted" role="alert">{{ pasteError }}</p>
        <button v-for="i in found" :key="i.key" type="button" class="item" @click="emit('pick', i.key)">
          <strong>{{ i.name }}</strong>
          <span class="muted">{{ i.detail }}</span>
        </button>
      </div>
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
.paste { display: flex; flex-direction: column; flex-shrink: 0; gap: 6px; padding-top: 8px; border-top: 1px solid var(--pe-border); }
input { display: block; box-sizing: border-box; width: 100%; margin-top: 4px; font: inherit; padding: 6px 10px; border: 1px solid var(--pe-border); border-radius: var(--pe-radius-sm); background: var(--pe-panel); color: var(--pe-text); }
.search { display: flex; gap: 8px; }
.search input { flex: 1; min-width: 0; margin-top: 0; }
.row { display: flex; flex-wrap: wrap; align-items: center; gap: 12px; }
</style>
