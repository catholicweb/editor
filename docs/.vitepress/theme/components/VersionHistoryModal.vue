<script setup>
import { ref, onMounted } from 'vue';
import { state } from '../lib/store.js';
import { listVersions, fetchVersion } from '../lib/api.js';

const emit = defineEmits(['close', 'restore']);

const rows = ref([]);
const loading = ref(true);
const loadError = ref('');

const dateFmt = new Intl.DateTimeFormat('es-ES', {
  dateStyle: 'medium',
  timeStyle: 'short',
});

// History comes straight from config-api (newest first): every config.json
// write is kept server-side as an immutable version. Nothing is stored locally;
// a version's content is fetched lazily from its public `url` at restore time.
onMounted(async () => {
  try {
    const list = await listVersions(state.apiBase, state.slug, state.editorToken);
    rows.value = list.map((v) => ({
      id: v.id,
      ts: new Date(v.timestamp).getTime(),
      url: v.url,
      loading: false,
      error: '',
    }));
  } catch (err) {
    loadError.value = err.message || String(err);
  } finally {
    loading.value = false;
  }
});

async function restoreRow(row) {
  if (row.loading) return;
  row.loading = true;
  row.error = '';
  try {
    const config = await fetchVersion(row.url);
    emit('restore', { config, label: row.id });
  } catch (err) {
    row.error = err.message || String(err);
  } finally {
    row.loading = false;
  }
}
</script>

<template>
  <div class="overlay" @click.self="$emit('close')">
    <div class="modal">
      <header>
        <h2>Historial de versiones</h2>
        <button class="close" @click="$emit('close')">✕</button>
      </header>

      <p v-if="loadError" class="error">{{ loadError }}</p>

      <div v-if="loading" class="loading">Cargando…</div>

      <template v-else>
        <div v-if="rows.length" class="list">
        <div v-for="row in rows" :key="row.id" class="row">
          <div class="meta">
            <span class="date">{{ dateFmt.format(row.ts) }}</span>
            <span v-if="row.error" class="row-error">{{ row.error }}</span>
          </div>
          <button
            class="restore-btn"
            :disabled="row.loading"
            @click="restoreRow(row)"
          >
            {{ row.loading ? 'Cargando…' : 'Restaurar' }}
          </button>
        </div>
      </div>

      <div v-else-if="!loadError" class="empty">
          <p>Aún no hay versiones guardadas.</p>
          <p class="hint">Cada guardado quedará registrado aquí para poder deshacer cambios.</p>
        </div>
      </template>
    </div>
  </div>
</template>

<style scoped>
.overlay {
  position: fixed;
  inset: 0;
  background: rgba(15, 17, 21, 0.5);
  backdrop-filter: blur(2px);
  display: flex;
  align-items: center;
  justify-content: center;
  z-index: 1000;
  padding: 24px;
}
.modal {
  background: var(--pe-panel);
  border-radius: var(--pe-radius-lg);
  width: 100%;
  max-width: 560px;
  max-height: 80vh;
  display: flex;
  flex-direction: column;
  overflow: hidden;
  border: 1px solid var(--pe-border);
  box-shadow: var(--pe-shadow-lg);
}
header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 14px 18px;
  border-bottom: 1px solid var(--pe-border);
}
header h2 {
  font-size: 15px;
  margin: 0;
  font-weight: 700;
}
.close {
  border: none;
  background: transparent;
  font-size: 16px;
  cursor: pointer;
  color: var(--pe-muted);
  border-radius: var(--pe-radius-sm);
  width: 30px;
  height: 30px;
  display: grid;
  place-items: center;
  transition: background var(--pe-transition), color var(--pe-transition);
}
.close:hover {
  background: var(--pe-hover);
  color: var(--pe-text);
}
.list {
  padding: 12px 18px 18px;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 10px 12px;
  border: 1px solid var(--pe-border);
  border-radius: var(--pe-radius);
  background: var(--pe-input-bg);
  transition: border-color var(--pe-transition), box-shadow var(--pe-transition);
}
.row:hover {
  border-color: var(--pe-accent);
  box-shadow: var(--pe-shadow-sm);
}
.meta {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}
.date {
  font-size: 13px;
  color: var(--pe-text);
  font-weight: 600;
}
.title {
  font-size: 12px;
  color: var(--pe-muted);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.row-error {
  font-size: 12px;
  color: var(--pe-danger);
}
.restore-btn {
  flex-shrink: 0;
  border: none;
  border-radius: var(--pe-radius);
  padding: 6px 14px;
  font-size: 13px;
  font-weight: 600;
  cursor: pointer;
  background: var(--pe-accent);
  color: #fff;
  transition: background var(--pe-transition), opacity var(--pe-transition);
}
.restore-btn:hover:not(:disabled) {
  background: var(--pe-accent-hover);
}
.restore-btn:disabled {
  opacity: 0.6;
  cursor: default;
}
.error {
  color: var(--pe-danger);
  background: var(--pe-danger-soft);
  font-size: 13px;
  border-radius: var(--pe-radius);
  padding: 8px 12px;
  margin: 12px 18px 0;
}
.loading,
.empty {
  padding: 40px 18px;
  text-align: center;
  color: var(--pe-muted);
  font-size: 13px;
}
.hint {
  color: var(--pe-muted);
  font-size: 12px;
  margin: 0;
}
</style>