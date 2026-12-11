<script setup>
import { computed, ref, nextTick, watch } from 'vue';
import { openRequest } from '../lib/auto-pages.js';
import WeekGrid from './WeekGrid.vue';
import EventEditorModal from './EventEditorModal.vue';
import EventTypeEditorModal from './EventTypeEditorModal.vue';
import { newEvent, generateId, startOfWeek, getEventFields } from '../lib/calendar.js';
import { state } from '../lib/store.js';
import { resolvePath } from '../lib/schema.js';
import { addEventType, removeEventType, findFieldByPath, migrateLegacyPageMode } from '../lib/event-types.js';

const props = defineProps({
  field: { type: Object, required: true },
  container: { type: Object, required: true },
  keyName: { type: [String, Number], required: true },
});

// Every datapath the calendar editor touches is configurable via the
// `calendario` field's options in pages.yml (keyList/keyDefaults/
// eventTypesPath), so renaming/relocating fields in the schema doesn't break it.
const opts = props.field.options || {};
const listKey = opts.keyList || 'list';
const defaultsKey = opts.keyDefaults || 'defaults';
const eventTypesPath = opts.eventTypesPath || 'event-types.list';

// Ensure the events object exists in the container
function ensureEventsShape() {
  if (!Array.isArray(props.container[listKey])) props.container[listKey] = [];
}
ensureEventsShape();

// The live events document. Read props.container through a computed so we
// follow the store's post-save/restore/refresh config swaps — state.config is
// replaced wholesale and `currentData` (the prop's source) reads the open tab
// live from the new tree. A one-time `const value = props.container` snapshot
// would hold a detached events doc whose edits isDirty/autosave can't see.
const value = computed(() => props.container);

// Get event fields from schema
const eventFields = computed(() => {
  return state.schema?.eventFields || getEventFields();
});

// The event-types source path, shared with EventEditorModal so the type select
// and the calendar read from the SAME place (single source of truth).
const eventTypesSource = computed(() => eventTypesPath);

// Load event types from the configured config dot-path (default: event-types tab)
const eventTypes = computed(() => {
  const data = resolvePath(state.config, eventTypesPath);
  return Array.isArray(data) ? data : [];
});

// Groups saved with the old three-way `pageMode` are converted to the new switches.
migrateLegacyPageMode(eventTypes.value);

// The schema's definition of an event type (pages.yml, tab `event-types`). The
// type editor is generated from its fields, so type editing is only offered when
// the schema defines them.
const eventTypesField = computed(() => findFieldByPath(state.schema, eventTypesPath));
const typesEditable = computed(() => !!eventTypesField.value?.fields?.length);

// The week currently shown by the day-by-day list (‹ Hoy ›).
const weekStart = ref(startOfWeek(new Date()));

// Event modal ----------------------------------------------------------
const editingIndex = ref(null); // index into value[listKey]
const modalOpen = computed(() => editingIndex.value !== null);
const editingEvent = computed(() =>
  editingIndex.value === null ? null : value.value[listKey]?.[editingIndex.value]
);

function editEvent(i) {
  editingIndex.value = i;
}
function addEvent(preset = {}) {
  const evt = newEvent(preset.type, eventFields.value);
  // Ensure value[listKey] exists before pushing
  if (!Array.isArray(value.value[listKey])) value.value[listKey] = [];
  value.value[listKey].push(evt);
  editingIndex.value = value.value[listKey].length - 1;
}
function removeEvent() {
  const i = editingIndex.value;
  if (i === null) return;
  if (!confirm('¿Eliminar este evento?')) return;
  if (value.value[listKey]) {
    value.value[listKey].splice(i, 1);
  }
  editingIndex.value = null;
}
async function duplicateEvent() {
  const src = editingEvent.value;
  if (!src) return;
  // Copy all fields except the id (a new one is generated). Legacy `except`
  // entries are never copied: they can no longer be seen or edited.
  const { id, except: _legacy, ...rest } = src;
  const evt = { ...rest, id: generateId('evt') };
  // Ensure value[listKey] exists before pushing
  if (!Array.isArray(value.value[listKey])) value.value[listKey] = [];
  value.value[listKey].push(evt);
  const newIndex = value.value[listKey].length - 1;
  closeModal();
  // Open the new event after the modal resets.
  nextTick(() => {
    editingIndex.value = newIndex;
  });
}
function closeModal() {
  editingIndex.value = null;
}

// Opened from «Páginas automáticas».
watch(() => openRequest.id, (id) => {
  if (!id || openRequest.kind === 'place') return;
  if (openRequest.kind === 'type') nextTick(() => editType(id));
  else {
    const i = value.value[listKey].findIndex((e) => e?.id === id);
    if (i >= 0) editingIndex.value = i;
  }
  openRequest.id = null;
}, { immediate: true });

// Event-type modal -----------------------------------------------------
const editingTypeId = ref(null);
const newTypeId = ref(null); // a type created in this session, discarded if left unnamed
const editingType = computed(() =>
  editingTypeId.value === null ? null : eventTypes.value.find((t) => t && t.id === editingTypeId.value) ?? null
);
function editType(id) {
  newTypeId.value = null;
  editingTypeId.value = id;
}
function addType() {
  const t = addEventType(state.config, eventTypesField.value, eventTypesPath);
  if (!t) return;
  newTypeId.value = t.id;
  editingTypeId.value = t.id;
}
function closeTypeModal() {
  const t = editingType.value;
  // A type that was just created and never named is dropped instead of being
  // left behind as a nameless entry.
  if (t && t.id === newTypeId.value && !String(t.label ?? '').trim()) {
    removeEventType(state.config, t.id, { events: value.value[listKey] || [], path: eventTypesPath });
  }
  newTypeId.value = null;
  editingTypeId.value = null;
}
function removeType() {
  const t = editingType.value;
  if (!t) return;
  removeEventType(state.config, t.id, { events: value.value[listKey] || [], path: eventTypesPath });
  newTypeId.value = null;
  editingTypeId.value = null;
}
</script>

<template>
  <div class="calendar-editor">
    <WeekGrid
      :events="value[listKey] || []"
      :defaults="value[defaultsKey] || {}"
      :event-types="eventTypes"
      :types-editable="typesEditable"
      :week-start="weekStart"
      @update:week-start="weekStart = $event"
      @edit-event="editEvent"
      @add-event="addEvent"
      @edit-type="editType"
      @add-type="addType"
    />

    <EventEditorModal
      v-if="modalOpen && editingEvent"
      :event="editingEvent"
      :event-types="eventTypes"
      :event-types-source="eventTypesSource"
      @close="closeModal"
      @remove="removeEvent"
      @duplicate="duplicateEvent"
    />

    <EventTypeEditorModal
      v-if="editingType && typesEditable"
      :key="editingType.id"
      :type="editingType"
      :fields="eventTypesField.fields"
      :events="value[listKey] || []"
      @close="closeTypeModal"
      @remove="removeType"
    />
  </div>
</template>

<style scoped>
.calendar-editor {
  display: flex;
  flex-direction: column;
  gap: 14px;
  width: 100%;
}
</style>
