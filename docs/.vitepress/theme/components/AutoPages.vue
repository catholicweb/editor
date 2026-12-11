<script setup>
import { computed, ref } from 'vue';
import { state } from '../lib/store.js';
import { autoPages, openRequest } from '../lib/auto-pages.js';

const query = ref('');
const all = computed(() => autoPages(state.config));
const total = computed(() => all.value.reduce((n, g) => n + g.items.length, 0));
const groups = computed(() => {
  const q = query.value.trim().toLowerCase();
  return all.value
    .map((g) => ({ ...g, items: g.items.filter((i) => i.title.toLowerCase().includes(q)) }))
    .filter((g) => g.items.length);
});

// Go to the tab that owns the item; its editor opens it.
function open(kind, id) {
  openRequest.kind = kind;
  openRequest.id = id;
  const tab = kind === 'place' ? 'places' : 'calendar';
  window.history.pushState({}, '', `${window.location.pathname}?edit=${tab}`);
  window.dispatchEvent(new PopStateEvent('popstate'));
}
</script>

<template>
  <details v-if="total" class="auto-pages">
    <summary>Páginas automáticas ({{ total }})</summary>
    <p class="note">Se crean solas a partir de tus lugares y eventos. Toca una para editarla en su origen.</p>
    <input v-if="total > 10" v-model="query" type="search" placeholder="Buscar página…" />
    <section v-for="g in groups" :key="g.kind">
      <h4>{{ g.label }}</h4>
      <button v-for="i in g.items" :key="i.id" type="button" @click="open(g.kind, i.id)">
        <span>{{ i.title }}</span>
        <span class="badge">Automática</span>
      </button>
    </section>
  </details>
</template>

<style scoped>
.auto-pages { border: 1px dashed var(--pe-border-strong); border-radius: var(--pe-radius); padding: 12px 14px; }
summary { cursor: pointer; font-weight: 600; font-size: 13px; }
.note, h4 { font-size: 12px; color: var(--pe-muted); margin: 10px 0 6px; }
input { width: 100%; box-sizing: border-box; }
button { display: flex; width: 100%; justify-content: space-between; gap: 8px; padding: 8px 4px; border: none; border-bottom: 1px solid var(--pe-border); background: transparent; color: inherit; text-align: left; cursor: pointer; }
button:hover { background: var(--pe-hover); }
.badge { font-size: 11px; color: var(--pe-muted); }
</style>
