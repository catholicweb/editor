<script setup>
import { ref, onMounted } from 'vue';
import { state } from '../lib/store.js';
import { listVersions, fetchVersion } from '../lib/api.js';
import { describeChanges, planUndo } from '../lib/undo.js';

const emit = defineEmits(['close', 'restore', 'undo']);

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

// Versions are immutable, so each one is downloaded at most once.
const cache = new Map();
async function load(row) {
  if (!cache.has(row.id)) cache.set(row.id, await fetchVersion(row.url));
  return cache.get(row.id);
}

async function restoreRow(row) {
  if (row.loading) return;
  row.loading = true;
  row.error = '';
  try {
    const config = await load(row);
    emit('restore', { config, label: row.id });
  } catch (err) {
    row.error = err.message || String(err);
  } finally {
    row.loading = false;
  }
}

// "Cambios": what this version changed relative to the one before it (the diff),
// plus what undoing it would do to the config you have open right now.
const open = ref(''); // id of the expanded row
const details = ref(null); // { prev, ver, changes, plan, first }

const REASON = { modified: 'se modificó después', deleted: 'se eliminó después' };
const KIND = { add: 'Añadido', remove: 'Eliminado', change: 'Modificado', move: 'Reordenado' };

async function toggleRow(row, index) {
  if (open.value === row.id) {
    open.value = '';
    details.value = null;
    return;
  }
  if (row.loading) return;
  row.loading = true;
  row.error = '';
  try {
    const prevRow = rows.value[index + 1]; // list is newest first
    const ver = await load(row);
    const prev = prevRow ? await load(prevRow) : null;
    const current = JSON.parse(JSON.stringify(state.config || {}));
    details.value = prev
      ? { prev, ver, changes: describeChanges(prev, ver), plan: planUndo(prev, ver, current), first: false }
      : { prev: null, ver, changes: [], plan: null, first: true };
    open.value = row.id;
  } catch (err) {
    row.error = err.message || String(err);
  } finally {
    row.loading = false;
  }
}

function undoRow(row) {
  if (!details.value || !details.value.plan) return;
  emit('undo', { prev: details.value.prev, ver: details.value.ver, label: row.id });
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
        <div v-for="(row, i) in rows" :key="row.id" class="item">
          <div class="row">
            <div class="meta">
              <span class="date">{{ dateFmt.format(row.ts) }}</span>
              <span v-if="row.error" class="row-error">{{ row.error }}</span>
            </div>
            <div class="actions">
              <button
                class="ghost-btn"
                :disabled="row.loading"
                @click="toggleRow(row, i)"
              >
                {{ open === row.id ? 'Ocultar' : 'Cambios' }}
              </button>
              <button
                class="restore-btn"
                :disabled="row.loading"
                @click="restoreRow(row)"
              >
                {{ row.loading ? 'Cargando…' : 'Restaurar' }}
              </button>
            </div>
          </div>

          <div v-if="open === row.id && details" class="detail">
            <p v-if="details.first" class="hint">
              Es la versión más antigua: no hay una anterior con la que comparar.
            </p>
            <template v-else>
              <h3>Cambios de esta versión ({{ details.changes.length }})</h3>
              <p v-if="!details.changes.length" class="hint">Sin diferencias de contenido con la versión anterior.</p>
              <ul v-else class="changes">
                <li v-for="(c, n) in details.changes" :key="n" :class="c.kind">
                  <span class="badge">{{ KIND[c.kind] }}</span>
                  <span class="path">{{ c.label }}</span>
                  <del v-if="c.before">{{ c.before }}</del>
                  <ins v-if="c.after">{{ c.after }}</ins>
                </li>
              </ul>

              <div class="undo-box">
                <p v-if="details.plan.ops.length">
                  <strong>Deshacer este cambio</strong> revertirá
                  {{ details.plan.ops.length }} parte(s) sobre la versión actual, sin tocar lo que editaste después.
                </p>
                <p v-else-if="details.plan.alreadyDone.length && !details.plan.conflicts.length" class="hint">
                  Nada que deshacer: la versión actual ya está como antes de este cambio.
                </p>
                <p v-else-if="!details.changes.length" class="hint">Nada que deshacer.</p>
                <template v-if="details.plan.conflicts.length">
                  <p class="warn">
                    {{ details.plan.conflicts.length }} parte(s) no se pueden deshacer y se dejarán como están:
                  </p>
                  <ul class="changes conflicts">
                    <li v-for="(c, n) in details.plan.conflicts" :key="n">
                      <span class="path">{{ c.label }}</span>
                      <span class="why">{{ REASON[c.reason] }}</span>
                    </li>
                  </ul>
                </template>
                <button
                  class="undo-btn"
                  :disabled="!details.plan.ops.length"
                  @click="undoRow(row)"
                >
                  Deshacer este cambio
                </button>
                <p class="hint">Se aplica como cambio pendiente: revísalo y guarda.</p>
              </div>
            </template>
          </div>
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
.item {
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.actions {
  display: flex;
  gap: 6px;
  flex-shrink: 0;
}
.ghost-btn {
  border: 1px solid var(--pe-border);
  background: transparent;
  color: var(--pe-text);
  border-radius: var(--pe-radius);
  padding: 6px 12px;
  font-size: 13px;
  font-weight: 600;
  cursor: pointer;
}
.ghost-btn:hover:not(:disabled) {
  border-color: var(--pe-accent);
}
.ghost-btn:disabled {
  opacity: 0.6;
  cursor: default;
}
.detail {
  border: 1px solid var(--pe-border);
  border-radius: var(--pe-radius);
  padding: 10px 12px;
  background: var(--pe-panel);
  font-size: 12.5px;
}
.detail h3 {
  margin: 0 0 6px;
  font-size: 13px;
}
.hint {
  color: var(--pe-muted);
  margin: 4px 0;
}
.changes {
  list-style: none;
  margin: 0 0 10px;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 4px;
  max-height: 220px;
  overflow-y: auto;
}
.changes li {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 6px;
  line-height: 1.4;
}
.badge {
  font-size: 11px;
  font-weight: 700;
  border-radius: 999px;
  padding: 1px 8px;
  background: var(--pe-hover);
  color: var(--pe-muted);
}
.add .badge { background: #dff5e3; color: #17692b; }
.remove .badge { background: var(--pe-danger-soft); color: var(--pe-danger); }
.change .badge { background: #fff1d6; color: #8a5a00; }
.path {
  font-weight: 600;
  word-break: break-word;
}
del,
ins {
  text-decoration: none;
  border-radius: 3px;
  padding: 0 4px;
  word-break: break-word;
}
del {
  background: var(--pe-danger-soft);
  color: var(--pe-danger);
  text-decoration: line-through;
}
ins {
  background: #dff5e3;
  color: #17692b;
}
.undo-box {
  border-top: 1px dashed var(--pe-border);
  padding-top: 8px;
}
.warn {
  color: #8a5a00;
  margin: 6px 0 4px;
}
.why {
  color: var(--pe-muted);
}
.undo-btn {
  border: none;
  border-radius: var(--pe-radius);
  padding: 7px 14px;
  font-size: 13px;
  font-weight: 600;
  cursor: pointer;
  background: var(--pe-accent);
  color: #fff;
}
.undo-btn:disabled {
  opacity: 0.5;
  cursor: default;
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