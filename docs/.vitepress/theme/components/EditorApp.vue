<script setup>
import { computed, ref, watch, onMounted, onUnmounted, nextTick } from 'vue';
import LoginView from './auth/LoginView.vue';
import AdminView from './auth/AdminView.vue';
import FieldBrowser from './FieldBrowser.vue';
import FieldsGroup from './FieldsGroup.vue';
import RegistrationsPanel from './RegistrationsPanel.vue';
import { regView } from '../lib/registrations.js';
import { resolveDeepLink } from '../lib/deeplink.js';
import { state, isLoggedIn, isDirty, currentData, login, redeemMagic, loadSavedSession, initBeforeUnloadHandler, openEntry, saveCurrent, restoreConfig, undoChange, DEFAULTS, applyNerdyConfig, logout, renewSession, adoptStoredToken } from '../lib/store.js';
import UserAvatar from './UserAvatar.vue';
import PeIcon from './PeIcon.vue';
import Preview from './Preview.vue';
import VersionHistoryModal from './VersionHistoryModal.vue';

// Parse deep link from URL parameter (e.g., ?edit=site.collaborators)
async function parseDeepLink(retryCount = 0) {
  if (!isLoggedIn.value) return;

  // No ?edit= (e.g. back to a URL without it): the registrations panel is just
  // another tab, so it closes and the open entry shows again.
  const editParam = new URLSearchParams(window.location.search).get('edit');
  if (!editParam) {
    regView.open = false;
    return;
  }

  // Wait for fileIndex to be populated
  if (!state.fileIndex || state.fileIndex.length === 0) {
    if (retryCount < 10) {
      // Retry after a short delay
      setTimeout(() => parseDeepLink(retryCount + 1), 100);
      return;
    } else {
      console.warn('[DeepLink] fileIndex not populated, giving up');
      return;
    }
  }

  // Path format: "tab.field" or just "tab" (see lib/deeplink.js)
  const link = resolveDeepLink(editParam, state.fileIndex);
  if (link.kind === 'registrations') {
    regView.open = true;
    return;
  }
  if (link.kind !== 'entry') {
    console.warn(`[DeepLink] Tab not found: ${link.tabName}`);
    return;
  }

  // Open the entry
  regView.open = false;
  await openEntry(link.entry);

  // If field specified, focus it
  if (link.fieldName) {
    focusField(link.fieldName);
  }
}

// Focus and highlight a specific field by name
function focusField(fieldName) {
  // Wait for next tick to ensure field is rendered
  nextTick(async () => {
    // The target may be an advanced field: expand «Mostrar más opciones» first.
    if (!document.querySelector(`[data-field-name="${fieldName}"]`)) {
      document.querySelectorAll('.main-panel .more-options[aria-expanded="false"]').forEach((b) => b.click());
      await nextTick();
    }
    // Find the field element by data attribute
    const fieldEl = document.querySelector(`[data-field-name="${fieldName}"]`);

    if (fieldEl) {
      // Scroll into view with smooth behavior
      fieldEl.scrollIntoView({ behavior: 'smooth', block: 'center' });

      // Add highlight effect
      fieldEl.classList.add('field-highlight');
      setTimeout(() => fieldEl.classList.remove('field-highlight'), 2000);

      // Try to focus the input within the field
      const input = fieldEl.querySelector('input, textarea, select');
      if (input && input.focus) {
        input.focus();
      }
    } else {
      console.warn(`[DeepLink] Field not found: ${fieldName}`);
    }
  });
}

const booting = ref(false);

// Load the site with the saved session. Connection values are always the fixed
// deployment config (DEFAULTS), never the saved ones.
async function resume() {
  const saved = loadSavedSession();
  if (!saved?.editorToken) {
    state.loadFailed = false;
    return;
  }
  booting.value = true;
  try {
    await login({ ...saved, apiBase: DEFAULTS.apiBase, dataBase: DEFAULTS.dataBase, schemaUrl: DEFAULTS.schemaUrl });
  } catch {
    // error already surfaced in state.error
  } finally {
    booting.value = false;
  }
}

let renewTimer = null;
function onVisible() {
  if (document.visibilityState === 'visible') renewSession();
}
function onOnline() {
  if (state.loadFailed) resume();
}

onMounted(async () => {
  initBeforeUnloadHandler(); // Auto-flush unsaved changes (keepalive) on leave

  // Listen for browser back/forward navigation
  window.addEventListener('popstate', handlePopState);
  window.addEventListener('online', onOnline);
  window.addEventListener('storage', adoptStoredToken);
  document.addEventListener('visibilitychange', onVisible);
  renewTimer = setInterval(renewSession, 6 * 60 * 60 * 1000);

  const code = new URLSearchParams(window.location.search).get('code');
  if (code) {
    booting.value = true;
    try {
      // Connection values are fixed deployment config (DEFAULTS), never taken
      // from a saved session.
      await redeemMagic({
        apiBase: DEFAULTS.apiBase,
        dataBase: DEFAULTS.dataBase,
        schemaUrl: DEFAULTS.schemaUrl,
        code,
      });
    } catch {
      // error already surfaced in state.error; fall through to the login form
    } finally {
      booting.value = false;
      const p = new URLSearchParams(window.location.search);
      p.delete('code');
      p.delete('slug');
      const qs = p.toString();
      window.history.replaceState({}, '', window.location.pathname + (qs ? `?${qs}` : ''));
    }
  }

  // The normal load, and also the fallback for an already-used link.
  if (!isLoggedIn.value && !state.loadFailed) await resume();
});

onUnmounted(() => {
  window.removeEventListener('popstate', handlePopState);
  window.removeEventListener('online', onOnline);
  window.removeEventListener('storage', adoptStoredToken);
  document.removeEventListener('visibilitychange', onVisible);
  clearInterval(renewTimer);
});

// Full-app view: the regular editor or the admin screen. Controlled by the
// header avatar; the admin screen can also flip back here.
const view = ref('editor');

// Watch for login completion and parse deep link. Reset to the editor view so
// a fresh login never lands back on a stale admin screen.
watch(isLoggedIn, (loggedIn) => {
  if (loggedIn) {
    view.value = 'editor';
    regView.open = false;
    // Small delay to ensure fileIndex is populated
    setTimeout(parseDeepLink, 100);
  }
});

// Handle browser back/forward navigation
function handlePopState() {
  parseDeepLink();
}

// Header title: '{site.title} - Editor', falling back to the site slug.
const headerTitle = computed(() =>
  (state.config?.info?.title || state.slug) + ' - Editor'
);

// Save-status indicator: shows whether the open data has reached the server.
// The same button also triggers a manual save on click.
const saveState = computed(() => {
  if (state.saving) return 'saving';
  return isDirty.value ? 'dirty' : 'saved';
});
const saveIcon = computed(() =>
  saveState.value === 'saving' ? 'arrow-path' : 'cloud-arrow-up'
);
const saveTitle = computed(() =>
  ({ saved: 'Guardado.', dirty: 'Sin guardar', saving: 'Guardando…' }[saveState.value])
);

function onSave() {
  saveCurrent().catch(() => {
    // Error already surfaced in state.error
  });
}

// Version/undo modal state.
const versionsOpen = ref(false);

function onRestore({ config }) {
  restoreConfig(config).catch(() => {
    // Error already surfaced in state.error
  });
  versionsOpen.value = false;
}

function onUndo({ prev, ver }) {
  undoChange(prev, ver).catch(() => {
    // Error already surfaced in state.error
  });
  versionsOpen.value = false;
}

// Calendar documents use a full-width editor instead of the 760px form.
const isCalendarDoc = computed(() =>
  (state.currentEntry?.fields || []).some((f) => f.type === 'calendario')
);
// `showIn: <tab>` shows a field on another tab; its data stays under its own tab.
const ownFields = computed(() =>
  state.currentEntry.fields.filter((f) => !f.showIn || f.showIn === state.currentEntry.contentName)
);
const borrowed = computed(() =>
  state.fileIndex
    .filter((e) => e !== state.currentEntry)
    .map((e) => ({ tabPath: e.tabPath, fields: e.fields.filter((f) => f.showIn === state.currentEntry.contentName) }))
    .filter((b) => b.fields.length)
);

// The side preview belongs to the Diseño tab only (pages get theirs in the sections editor modal).
const showPreviewSide = computed(() => !regView.open && state.currentEntry?.contentName === 'theme');
</script>

<template>
  <div v-if="booting" class="boot-screen">
    <div class="boot-card">
      <span class="brand-mark">✚</span>
      <div class="spinner" />
      <p class="boot-msg">Conectando…</p>
    </div>
  </div>

  <div v-else-if="!isLoggedIn && state.loadFailed" class="boot-screen">
    <div class="boot-card">
      <span class="brand-mark">✚</span>
      <p class="boot-msg">{{ state.error || 'No se pudo cargar. Comprueba tu conexión.' }}</p>
      <button type="button" :disabled="state.loading" @click="resume">Reintentar</button>
      <button type="button" @click="logout">Entrar con otro correo</button>
    </div>
  </div>

  <LoginView v-else-if="!isLoggedIn" />

  <AdminView v-else-if="view === 'admin'" @back="view = 'editor'" />

  <div v-else class="editor-shell">
    <header class="editor-header">
      <div class="header-left">
        <!-- Avatar = current user's site icon (diseño > icono del sitio), falling
             back to the brand mark. Clicking it opens the admin screen. -->
        <UserAvatar :src="state.config?.theme?.icon" @click="view = 'admin'" />
        <span class="header-brand-title">{{ headerTitle }}</span>
      </div>
      <div class="header-actions">
        <button
          class="header-icon-btn"
          title="Historial de versiones"
          aria-label="Historial de versiones"
          @click="versionsOpen = true"
        >
          <PeIcon name="heroicons-solid:clock" :size="20" />
        </button>
        <button
          class="header-icon-btn save-indicator-btn"
          :class="saveState"
          :title="saveTitle"
          :aria-label="saveTitle"
          :disabled="state.saving"
          @click="onSave"
        >
          <PeIcon :name="saveIcon" :size="20" />
        </button>
      </div>
    </header>

    <div class="editor-body">
    <aside class="sidebar">
      <FieldBrowser />
    </aside>

    <main class="main-panel">
      <transition name="fade">
        <p v-if="state.error" class="error banner">{{ state.error }}</p>
      </transition>
      <transition name="fade">
        <p v-if="state.info" class="info banner">{{ state.info }}</p>
      </transition>

      <div :class="{ 'with-preview': showPreviewSide }">
        <div v-if="regView.open" class="document document-wide">
          <RegistrationsPanel />
        </div>
        <div
          v-else-if="state.currentEntry"
          class="document"
          :class="{ 'document-wide': isCalendarDoc }"
        >
          <FieldsGroup :fields="ownFields" :container="currentData" />
          <FieldsGroup
            v-for="b in borrowed"
            :key="b.tabPath"
            :fields="b.fields"
            :container="state.config[b.tabPath]"
            style="margin-top: 18px"
          />
          <div v-if="state.currentEntry?.contentName === 'nerdy'" class="nerdy-actions" style="margin-top: 1rem; padding: 1rem; border: 1px solid #ddd; border-radius: 8px; background: #fafafa;">
            <div v-if="!state.nerdyValid" style="color: #c00; font-weight: bold; margin-bottom: 0.5rem;">JSON inválido — corrige antes de aplicar.</div>
            <button type="button" :disabled="!state.nerdyValid" @click="applyNerdyConfig()" style="padding: 0.5rem 1rem; font-size: 1rem;">Apply / Guardar cambios</button>
          </div>
        </div>
        <div v-if="showPreviewSide" style="height: 100%; overflow: hidden;">
          <Preview />
        </div>
      </div>

    </main>

  </div>

    <VersionHistoryModal
      v-if="versionsOpen"
      @close="versionsOpen = false"
      @restore="onRestore"
      @undo="onUndo"
    />
  </div>
</template>

<style scoped>
.editor-shell {
  display: flex;
  flex-direction: column;
  position: relative;
  height: 100vh;
  background: var(--pe-bg);
  color: var(--pe-text);
  overflow: hidden;
}

/* ---------- Header ---------- */
.editor-header {
  flex-shrink: 0;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  height: 56px;
  padding: 0 16px;
  box-sizing: border-box;
  background: var(--pe-panel);
  border-bottom: 1px solid var(--pe-border);
  position: relative;
  z-index: 30; /* stay above the mobile backdrop so buttons remain clickable */
}
.header-left {
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
}
.header-brand-title {
  font-weight: 700;
  font-size: 14px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.header-actions {
  display: flex;
  align-items: center;
  gap: 4px;
}
.header-icon-btn {
  display: grid;
  place-items: center;
  width: 36px;
  height: 36px;
  border-radius: var(--pe-radius-sm);
  border: none;
  background: transparent;
  color: var(--pe-muted);
  cursor: pointer;
  transition: background var(--pe-transition), color var(--pe-transition);
}
.header-icon-btn:hover {
  background: var(--pe-hover);
  color: var(--pe-text);
}
/* Save indicator: two colours (saved/sin guardar) plus a transient saving state */
.save-indicator-btn.saved {
  color: var(--pe-success);
}
.save-indicator-btn.dirty {
  color: var(--pe-danger);
}
.save-indicator-btn.saving {
  color: var(--pe-accent);
}

.editor-body {
  flex: 1;
  min-height: 0;
  display: flex;
  overflow: hidden;
  position: relative;
}

@media (min-width: 860px) {
  .with-preview {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 1rem;
  }
}

/* ---------- Sidebar ---------- */
.sidebar {
  width: 164px;
  flex-shrink: 0;
  border-right: 1px solid var(--pe-border);
  display: flex;
  flex-direction: column;
  background: var(--pe-panel);
  z-index: 20;
}

/* ---------- Main panel ---------- */
.main-panel {
  flex: 1;
  overflow-y: auto;
  padding: 36px 36px 96px;
  min-width: 0;
  position: relative;
  padding-bottom: 250px !important;
}

/* ---------- Banners ---------- */
.banner {
  font-size: 13px;
  margin: 0 0 16px;
  padding: 9px 14px;
  border-radius: var(--pe-radius);
  border: 1px solid transparent;
}
.error {
  color: var(--pe-danger);
  background: var(--pe-danger-soft);
  border-color: var(--pe-danger-soft);
}
.info {
  color: var(--pe-success);
  background: var(--pe-success-soft);
  border-color: var(--pe-success-soft);
}

/* ---------- Empty state ---------- */
.document {
  max-width: 760px;
}
.document.document-wide {
  max-width: none;
}
.empty-state {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  text-align: center;
  gap: 12px;
  color: var(--pe-muted);
  font-size: 14px;
  padding: 80px 20px;
}
.empty-icon {
  font-size: 40px;
  opacity: 0.6;
}
/* ---------- Portrait bottom bar (single nav bar reoriented by aspect ratio) ---------- */
/* The base layout (editor-body row, sidebar on the left) is the landscape view.
   In portrait the same bar flows to the bottom as a horizontal toolbar. */
@media (orientation: portrait) {
  .editor-body {
    flex-direction: column;
  }
  .main-panel {
    order: 1;
    padding-bottom: 96px; /* Space for the bottom bar */
  }
  .sidebar {
    order: 2;
    width: 100%;
    height: auto;
    flex: none;
    border-right: none;
    border-top: 1px solid var(--pe-border);
  }
}

/* ---------- Responsive ---------- */
@media (max-width: 860px) {
  .main-panel {
    padding: 18px 18px 96px;
  }
}

/* ---------- Transitions ---------- */
.fade-enter-active,
.fade-leave-active {
  transition: opacity var(--pe-transition);
}
.fade-enter-from,
.fade-leave-to {
  opacity: 0;
}

/* ---------- Boot / auto-login splash ---------- */
.boot-screen {
  position: fixed;
  inset: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  background: var(--pe-bg);
  padding: 24px;
}
.boot-card {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 14px;
  padding: 32px 40px;
  background: var(--pe-panel);
  border: 1px solid var(--pe-border);
  border-radius: var(--pe-radius-lg);
  box-shadow: var(--pe-shadow-lg);
}
.boot-card .brand-mark {
  display: grid;
  place-items: center;
  width: 40px;
  height: 40px;
  border-radius: 12px;
  background: var(--pe-accent-soft);
  color: var(--pe-accent);
  font-weight: 700;
  font-size: 20px;
}
.boot-msg {
  margin: 0;
  font-size: 13px;
  color: var(--pe-muted);
}
.boot-card button {
  padding: 10px 16px;
  border: 1px solid var(--pe-border);
  border-radius: var(--pe-radius);
  background: var(--pe-panel);
  color: var(--pe-text);
  font-weight: 600;
  cursor: pointer;
}
.spinner {
  width: 26px;
  height: 26px;
  border-radius: 50%;
  border: 3px solid var(--pe-border);
  border-top-color: var(--pe-accent);
  animation: pe-spin 0.7s linear infinite;
}
@keyframes pe-spin {
  to {
    transform: rotate(360deg);
  }
}
</style>
