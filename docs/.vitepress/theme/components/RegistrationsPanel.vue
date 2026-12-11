<script setup>
// Pestaña "Inscripciones": inscripciones recibidas por los formularios de la web.
// Todos los editores del sitio ven los datos. Se cargan al abrir la pestaña y no se
// guardan en el navegador. Las inscripciones se borran solas un año después de su
// última modificación (no se anima a conservar copias).
import { ref, computed, onMounted, watch } from 'vue';
import { state } from '../lib/store.js';
import * as regs from '../lib/registrations.js';
import PeIcon from './PeIcon.vue';

const loading = ref(true);
const error = ref('');
const items = ref([]);
const query = ref('');
const subscribed = ref(null); // null = aún sin cargar
const subBusy = ref(false);
const subError = ref('');
const copied = ref('');
const editingId = ref(''); // inscripción cuyo enlace de edición se está generando

const siteTitle = computed(() => state.config?.info?.title || state.slug);
const questions = computed(() => regs.choiceQuestions(state.config));
// Cada grupo lleva, además, el recuento (en personas) de las preguntas de «Elegir una opción».
const groups = computed(() =>
  regs.groupByEvent(items.value).map((g) => ({ ...g, choices: regs.choiceCounts(g.items, questions.value) })),
);
// Filtro por chips: por grupo de eventos, { [idPregunta]: [opciones elegidas | NONE] }. Pulsar un chip lo activa,
// pulsarlo otra vez lo quita; dentro de una pregunta se pueden activar varios chips (O: quien eligió cualquiera de
// ellos) y entre preguntas se combinan (Y). También filtra la lista de espera.
const NONE = regs.NONE;
const filters = ref({});
const isActive = (g, q, value) => (filters.value[g.key]?.[q.id] || []).includes(value);
const hasFilter = (g) => Object.keys(filters.value[g.key] || {}).length > 0;
function toggleFilter(g, q, value) {
  filters.value = { ...filters.value, [g.key]: regs.toggleChip(filters.value[g.key], q.id, value) };
}
function clearFilters(g) {
  const { [g.key]: _drop, ...rest } = filters.value;
  filters.value = rest;
}
// Los eventos pasados se esconden hasta pulsar «Mostrar pasadas»; al buscar se miran todos.
const showPast = ref(false);
const pastKeys = computed(() => regs.pastEventKeys(state.config));
const pastCount = computed(() => groups.value.filter((g) => pastKeys.value.has(g.key)).length);
// Cada evento empieza plegado; al buscar se despliegan los que coinciden.
const opened = ref({});
const isOpen = (g) => searching.value || !!opened.value[g.key];
function toggleOpen(g) {
  opened.value = { ...opened.value, [g.key]: !opened.value[g.key] };
}
// Toda la tarjeta despliega el evento; ya abierta, solo la cabecera lo pliega (no la tabla).
// Los botones y enlaces hacen lo suyo, y seleccionar texto no cuenta como pulsar.
function onCardClick(e, g) {
  if (searching.value || e.target.closest('button, a') || window.getSelection()?.toString()) return;
  if (opened.value[g.key] && !e.target.closest('.group-head')) return;
  toggleOpen(g);
}
const visible = computed(() =>
  groups.value
    .filter((g) => showPast.value || searching.value || !pastKeys.value.has(g.key))
    .map((g) => {
      const keep = (i) => regs.passesChips(filters.value[g.key], i) && regs.matches(i, query.value);
      return { ...g, rows: g.items.filter(keep), waitRows: g.waiting.filter(keep) };
    })
    .filter((g) => g.rows.length || g.waitRows.length || hasFilter(g)),
);
const searching = computed(() => query.value.trim() !== '');
const narrowed = (g) => searching.value || hasFilter(g);

const when = (ms) => new Date(ms).toLocaleString('es-ES', { dateStyle: 'short', timeStyle: 'short' });

async function load() {
  loading.value = true;
  error.value = '';
  try {
    items.value = (await regs.listRegistrations(state.apiBase, state.slug, state.editorToken)).registrations || [];
  } catch (e) {
    error.value = e.message;
  } finally {
    loading.value = false;
  }
}

async function loadSubscription() {
  subError.value = '';
  try {
    subscribed.value = await regs.getSubscription(state.apiBase, state.slug, state.editorToken);
  } catch (e) {
    subError.value = e.message;
  }
}

async function toggleSubscription() {
  if (subBusy.value || subscribed.value === null) return;
  subBusy.value = true;
  subError.value = '';
  try {
    subscribed.value = await regs.setSubscription(state.apiBase, state.slug, state.editorToken, !subscribed.value);
  } catch (e) {
    subError.value = e.message;
  } finally {
    subBusy.value = false;
  }
}

// Abre el formulario de edición de la web (el mismo enlace que recibe el visitante por correo).
// La pestaña se abre antes de la petición para que el navegador no la bloquee como ventana emergente.
async function editRegistration(r) {
  if (editingId.value) return;
  editingId.value = r.id;
  error.value = '';
  const tab = window.open('about:blank', '_blank');
  try {
    const link = await regs.getEditLink(state.apiBase, state.slug, state.editorToken, r.id);
    if (tab) tab.location.href = link;
    else window.open(link, '_blank');
  } catch (e) {
    if (tab) tab.close();
    error.value = e.message;
  } finally {
    editingId.value = '';
  }
}

function downloadCsv(list, name) {
  regs.downloadText(`inscripciones-${regs.fileSafe(name)}.csv`, regs.toCsv(list));
}

function print(gs, title) {
  regs.printDocument(regs.printHtml(gs, { title }));
}

async function copyEmails(g, list = g.items) {
  const text = regs.uniqueEmails(list).join(', ');
  try {
    await navigator.clipboard.writeText(text);
    copied.value = list === g.items ? g.key : `${g.key}:wait`;
    setTimeout(() => (copied.value = ''), 2000);
  } catch {
    window.prompt('Copia los correos:', text);
  }
}

onMounted(() => {
  load();
  loadSubscription();
});
// Cambio de sitio (multisesión): recargar los datos del nuevo sitio.
watch(
  () => state.slug,
  () => {
    items.value = [];
    filters.value = {};
    opened.value = {};
    showPast.value = false;
    subscribed.value = null;
    load();
    loadSubscription();
  },
);
</script>

<template>
  <section class="regs">
    <h2>Inscripciones</h2>

    <p v-if="error" class="msg error">{{ error }}</p>
    <p v-else-if="loading" class="muted">Cargando…</p>

    <p v-else-if="!items.length" class="empty">
      Todavía no hay inscripciones. Para que un evento (o un grupo de eventos) tenga formulario, activa
      «Crear formulario de inscripción» en el calendario.
    </p>

    <template v-else>
      <div class="search">
        <PeIcon name="magnifying-glass" :size="16" />
        <input v-model="query" type="search" placeholder="Buscar por nombre, teléfono, correo, alergia…" aria-label="Buscar" />
      </div>
      <p v-if="searching && !visible.length" class="muted">Ninguna inscripción coincide con la búsqueda.</p>

      <article
        v-for="g in visible"
        :key="g.key"
        class="group"
        :class="{ clickable: !searching, open: isOpen(g) }"
        @click="onCardClick($event, g)"
      >
        <header class="group-head">
          <div>
            <h3>
              <button type="button" class="group-toggle" :aria-expanded="isOpen(g)" :disabled="searching" @click="toggleOpen(g)">
                <span class="caret" aria-hidden="true">▸</span> {{ g.label }}
              </button>
            </h3>
            <p class="muted">
              {{ g.people }} personas · {{ g.count }} inscripciones
              <template v-if="g.waiting.length"> · {{ g.waiting.length }} en lista de espera</template>
              <template v-if="narrowed(g)"> · {{ g.rows.length + g.waitRows.length }} coinciden</template>
            </p>
            <p v-for="q in isOpen(g) ? g.choices : []" :key="q.id" class="choices">
              <strong>{{ q.label }}:</strong>
              <button
                v-for="o in q.options"
                :key="o.value"
                type="button"
                class="chip"
                :class="{ active: isActive(g, q, o.value) }"
                :aria-pressed="isActive(g, q, o.value)"
                :title="`${o.count} personas · ${o.registrations} inscripciones — pulsa para filtrar`"
                @click="toggleFilter(g, q, o.value)"
              >{{ o.value }} <b>{{ o.count }}</b></button>
              <button
                v-if="q.none"
                type="button"
                class="chip none"
                :class="{ active: isActive(g, q, NONE) }"
                :aria-pressed="isActive(g, q, NONE)"
                :title="`${q.none} personas · ${q.noneRegistrations} inscripciones — pulsa para filtrar`"
                @click="toggleFilter(g, q, NONE)"
              >sin responder <b>{{ q.none }}</b></button>
            </p>
            <p v-for="q in isOpen(g) ? g.choices.filter((c) => c.groups) : []" :key="`l${q.id}`" class="choices muted">
              Límites de «{{ q.label }}»:
              <span v-for="lg in q.groups" :key="lg.values.join('|')" :class="{ full: lg.taken >= lg.limit }">
                {{ lg.values.join(' + ') }} {{ lg.taken }}/{{ lg.limit }}
              </span>
            </p>
            <p v-if="isOpen(g) && hasFilter(g)" class="choices">
              <button type="button" class="link-btn" @click="clearFilters(g)">Quitar filtros</button>
            </p>
          </div>
          <div v-if="isOpen(g)" class="actions">
            <button type="button" class="btn" @click="copyEmails(g)">
              <PeIcon name="clipboard-document" :size="16" /> {{ copied === g.key ? '¡Copiados!' : 'Copiar correos' }}
            </button>
            <button type="button" class="btn" @click="downloadCsv(g.items, g.label)">
              <PeIcon name="arrow-down-tray" :size="16" /> CSV
            </button>
            <button type="button" class="btn" @click="print([g], `${g.label} · ${siteTitle}`)">
              <PeIcon name="printer" :size="16" /> Imprimir
            </button>
          </div>
        </header>

        <div v-if="isOpen(g)" class="table-wrap">
          <table>
            <thead>
              <tr><th>Responsable</th><th class="num">Pers.</th><th>Observaciones</th><th>Teléfono</th><th>Correo</th><th>Alta</th><th class="edit-col"></th></tr>
            </thead>
            <tbody>
              <tr v-for="r in g.rows" :key="r.id">
                <td>{{ r.name }}</td>
                <td class="num">{{ r.people }}</td>
                <td class="notes">{{ regs.notesWithExtra(r) }}</td>
                <td><a :href="`tel:${r.phone}`">{{ r.phone }}</a></td>
                <td><a :href="`mailto:${r.email}`">{{ r.email }}</a></td>
                <td class="muted nowrap">{{ when(r.createdAt) }}</td>
                <td class="edit-col">
                  <button
                    type="button"
                    class="icon-btn"
                    title="Editar esta inscripción (como si usara el enlace de su correo; no se le envía ningún aviso)"
                    aria-label="Editar inscripción"
                    :disabled="editingId === r.id"
                    @click="editRegistration(r)"
                  >
                    <PeIcon name="pencil-square" :size="16" />
                  </button>
                </td>
              </tr>
            </tbody>
          </table>
        </div>

        <div v-if="isOpen(g) && g.waitRows.length" class="waiting">
          <div class="waiting-head">
            <h4>Lista de espera</h4>
            <p class="muted">
              {{ g.waitRows.reduce((n, r) => n + (Number(r.people) || 0), 0) }} personas · no ocupan plaza. Cuando quede sitio, llámales y,
              puedes confirmar su plaza editando su inscripción (lápiz) y desmarcando «En lista de espera», o decirles que usen el enlace de su correo: ahí podrán confirmarla ellos mismos si hay sitio. No se les avisa automáticamente.
            </p>
            <button type="button" class="btn" @click="copyEmails(g, g.waitRows)">
              <PeIcon name="clipboard-document" :size="16" /> {{ copied === `${g.key}:wait` ? '¡Copiados!' : 'Copiar correos' }}
            </button>
          </div>
          <div class="table-wrap">
            <table>
              <thead>
                <tr><th>Responsable</th><th class="num">Pers.</th><th>Observaciones</th><th>Teléfono</th><th>Correo</th><th>Alta</th><th class="edit-col"></th></tr>
              </thead>
              <tbody>
                <tr v-for="r in g.waitRows" :key="r.id">
                  <td>{{ r.name }}</td>
                  <td class="num">{{ r.people }}</td>
                  <td class="notes">{{ regs.notesWithExtra(r) }}</td>
                  <td><a :href="`tel:${r.phone}`">{{ r.phone }}</a></td>
                  <td><a :href="`mailto:${r.email}`">{{ r.email }}</a></td>
                  <td class="muted nowrap">{{ when(r.createdAt) }}</td>
                  <td class="edit-col">
                    <button
                      type="button"
                      class="icon-btn"
                      title="Editar esta inscripción (para confirmar su plaza, desmarca «En lista de espera»)"
                      aria-label="Editar inscripción"
                      :disabled="editingId === r.id"
                      @click="editRegistration(r)"
                    >
                      <PeIcon name="pencil-square" :size="16" />
                    </button>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      </article>

      <button v-if="pastCount && !searching" type="button" class="btn past-toggle" @click="showPast = !showPast">
        {{ showPast ? 'Ocultar pasadas' : `Mostrar pasadas (${pastCount})` }}
      </button>
    </template>

    <footer class="regs-foot">
      <label class="notify" :class="{ busy: subBusy }">
        <button
          type="button"
          class="toggle-switch"
          :class="{ active: subscribed === true }"
          role="switch"
          :aria-checked="subscribed === true"
          :disabled="subscribed === null || subBusy"
          @click="toggleSubscription"
        >
          <span class="toggle-thumb"></span>
        </button>
        <span>Notificar cambios<template v-if="state.email"> a {{ state.email }}</template></span>
      </label>
      <p v-if="subError" class="msg error">{{ subError }}</p>

      <p class="retention">
        Usa estos datos únicamente para organizar el evento. Por normativa legal, las inscripciones se borran
        automáticamente un año después de su última modificación.
      </p>
    </footer>
  </section>
</template>

<style scoped>
.regs { display: flex; flex-direction: column; gap: 14px; padding-bottom: 32px; }
.group-head { display: flex; flex-wrap: wrap; align-items: flex-start; justify-content: space-between; gap: 10px; }
h2 { margin: 0; font-size: 20px; }
h3 { margin: 0; font-size: 16px; }
.group-toggle { padding: 0; font: inherit; color: inherit; text-align: left; background: none; border: 0; cursor: pointer; }
.group-toggle:disabled { cursor: default; }
.caret { display: inline-block; font-size: 11px; color: var(--pe-muted); }
.group-toggle[aria-expanded='true'] .caret { transform: rotate(90deg); }
.past-toggle { align-self: center; }
.muted { color: var(--pe-muted); font-size: 13px; margin: 2px 0 0; }
.choices { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 6px; margin: 6px 0 0; font-size: 13px; }
.chip {
  padding: 1px 8px; font: inherit; color: inherit; background: var(--pe-accent-soft);
  border: 1px solid transparent; border-radius: 999px; cursor: pointer;
}
.chip:hover { background: var(--pe-accent-soft-hover); }
.chip.none { background: none; border: 1px dashed var(--pe-border); color: var(--pe-muted); }
.chip.active, .chip.active:hover { background: var(--pe-accent); border: 1px solid var(--pe-accent); color: #fff; }
.choices .full { color: var(--pe-danger); font-weight: 600; }
.waiting { margin-top: 14px; padding-top: 10px; border-top: 1px dashed var(--pe-border); }
.waiting-head { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 6px 10px; }
.waiting-head h4 { margin: 0; font-size: 14px; }
.waiting-head .muted { flex: 1 1 260px; }
.link-btn { padding: 0; font: inherit; font-size: 13px; color: var(--pe-accent); background: none; border: 0; cursor: pointer; text-decoration: underline; }
.actions { display: flex; flex-wrap: wrap; gap: 6px; }
.btn {
  display: inline-flex; align-items: center; gap: 6px; padding: 6px 10px; font: inherit; font-size: 13px;
  color: var(--pe-text); background: var(--pe-panel); border: 1px solid var(--pe-border);
  border-radius: var(--pe-radius-sm); cursor: pointer;
}
.btn:hover:not(:disabled) { background: var(--pe-hover); }
.btn:disabled { opacity: 0.5; cursor: default; }
.regs-foot {
  display: flex; flex-direction: column; gap: 8px; margin-top: 28px; padding-top: 16px;
  border-top: 1px solid var(--pe-border); font-size: 12px; color: var(--pe-muted);
}
.notify { display: inline-flex; align-self: flex-start; align-items: center; gap: 10px; cursor: pointer; }
.notify.busy { opacity: 0.6; }
.retention { margin: 0; }
/* Mismo interruptor que los campos sí/no (ScalarInput.vue). */
.toggle-switch {
  position: relative; width: 44px; height: 24px; flex-shrink: 0; padding: 0; cursor: pointer;
  background: var(--pe-border); border: 1px solid var(--pe-border-strong); border-radius: 12px;
  transition: background var(--pe-transition), border-color var(--pe-transition);
}
.toggle-switch.active { background: var(--pe-accent); border-color: var(--pe-accent); }
.toggle-switch:disabled { opacity: 0.5; cursor: default; }
.toggle-thumb {
  position: absolute; top: 2px; left: 2px; width: 18px; height: 18px; border-radius: 50%;
  background: #fff; box-shadow: 0 1px 3px rgba(0,0,0,0.2); transition: transform var(--pe-transition);
}
.toggle-switch.active .toggle-thumb { transform: translateX(20px); }
/* Igual que .list-search (FieldRenderer.vue), el buscador de lugares y páginas. */
.search {
  display: flex; align-items: center; gap: 8px; padding: 0 14px; color: var(--pe-accent);
  background: var(--pe-accent-soft); border: 1px solid transparent; border-radius: 999px;
}
.search:focus-within { border-color: var(--pe-accent); box-shadow: var(--pe-ring); }
.search input {
  flex: 1; min-width: 0; padding: 8px 0; font: inherit; font-size: 13px; color: var(--pe-text);
  background: transparent; border: none; outline: none;
}
.search input::placeholder { color: var(--pe-muted); }
.group.clickable:not(.open), .group.clickable .group-head { cursor: pointer; }
.group { border: 1px solid var(--pe-border); border-radius: var(--pe-radius-sm); background: var(--pe-panel); padding: 12px; }
.table-wrap { overflow-x: auto; margin-top: 8px; }
table { width: 100%; border-collapse: collapse; font-size: 13px; }
th, td { text-align: left; vertical-align: top; padding: 6px 8px; border-bottom: 1px solid var(--pe-border); }
th { font-size: 11px; text-transform: uppercase; letter-spacing: 0.03em; color: var(--pe-muted); }
.num { text-align: right; white-space: nowrap; }
.nowrap { white-space: nowrap; }
.edit-col { width: 1%; white-space: nowrap; text-align: right; }
.icon-btn {
  display: inline-flex; align-items: center; padding: 4px; color: var(--pe-muted); background: none;
  border: 1px solid transparent; border-radius: var(--pe-radius-sm); cursor: pointer;
}
.icon-btn:hover:not(:disabled) { color: var(--pe-text); background: var(--pe-hover); border-color: var(--pe-border); }
.icon-btn:disabled { opacity: 0.5; cursor: default; }
.notes { white-space: pre-wrap; min-width: 160px; }
.msg.error { color: var(--pe-danger); background: var(--pe-danger-soft); padding: 8px 10px; border-radius: var(--pe-radius); margin: 0; }
.empty { padding: 24px 8px; text-align: center; color: var(--pe-muted); }
</style>
