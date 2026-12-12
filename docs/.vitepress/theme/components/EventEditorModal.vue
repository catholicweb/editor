<script setup>
import { computed, ref } from 'vue';
import FieldRenderer from './FieldRenderer.vue';
import InheritField from './InheritField.vue';
import PeIcon from './PeIcon.vue';
import { state } from '../lib/store.js';
import { resolveFieldDef } from '../lib/schema.js';
import { isVisible } from '../lib/showif.js';
import { isCollapsedInEvent } from '../lib/advanced.js';
import {
  getEventFields,
  getTypeConfig,
  getTypeFieldDefaults,
  inheritedBoolean,
  isFieldSet,
  mergeTypeDefaults,
} from '../lib/calendar.js';

const props = defineProps({
  event: { type: Object, required: true }, // reactive ref into events[]
  eventTypes: { type: Array, default: () => [] },
  // Config dot-path to the event-types array, passed down by CalendarEditor so
  // the type select reads from the SAME source as the calendar (not hardcoded).
  eventTypesSource: { type: String, default: 'event-types.list' },
});
const emit = defineEmits(['close', 'remove', 'duplicate']);

const components = computed(() => state.schema?.components || {});

// The schema's event field set (pages.yml `components.event`).
const eventFieldList = computed(() => state.schema?.eventFields || getEventFields());

// Switches (boolean fields) never follow the "group default" rule below: they
// have their own third "inherit from the group" state (InheritField), which
// already says what the group's value is. A switch is hidden behind
// "Mostrar más opciones" while it is in that inherit state (key absent from the
// event) and shown once the event sets an explicit Sí / No (advanced switches:
// only if that differs from the inherited value, see lib/advanced.js).
const switchNames = computed(
  () => new Set(eventFieldList.value.filter((f) => f.type === 'boolean').map((f) => f.name))
);

// Build a concrete, resolved field def for a logical event field. Fields
// declared with `component:` borrow their type/options from pages.yml's
// components (location/times/rrule).
// The `location` and `times` fields are forced to single-value (multiple: false)
// in the event editor — the user can only pick one place/time per event.
function fieldDefFor(f) {
  if (f.component) {
    const def = resolveFieldDef({ name: f.name, component: f.component, label: f.label }, components.value);
    // Force single-value for location and times in the event editor
    // only if the field is not set to multiple in pages.yml.
    if ((f.name === 'location' || f.name === 'times') && def.options && !def.options.multiple) {
      def.options = { ...def.options, multiple: false };
    }
    return def;
  }
  return { ...f };
}

// What a switch the event leaves unset resolves to (the group's value, else No).
function inheritedFor(f) {
  return inheritedBoolean(f, props.event.type, props.eventTypes);
}

// Field names that are hidden until the user asks for "Mostrar más opciones":
//  - Regular fields: hidden only when BOTH hold: 1) the type defines a default
//    for that field, AND 2) the event itself has no value set (empty/unset).
//    This way a user can always override a type default on a specific event.
//    The rrule 'never' marker is a non-empty value, so setting a type's rrule
//    to 'never' hides the rrule input (useful for funerals / non-repeating events).
//  - Switches: hidden whenever the event leaves them on "Heredar" (no explicit
//    true/false on the event), so the value is inherited from the group.
const typeDefaultFieldNames = computed(() => {
  const defaults = getTypeFieldDefaults(props.event.type, props.eventTypes);
  const event = props.event;
  const names = new Set(
    Object.keys(defaults).filter((name) => {
      if (switchNames.value.has(name)) return false; // switches: handled below
      if (!isFieldSet(defaults[name])) return false; // type has no default → never hide
      // type has a default → hide only if the event itself is empty for this field
      return !isFieldSet(event[name]);
    })
  );
  for (const f of eventFieldList.value) {
    // inheriting switches, and `advanced` fields left untouched → hidden
    if (isCollapsedInEvent(f, event, inheritedFor(f))) names.add(f.name);
  }
  return names;
});

// Fields hidden because they inherit (a group default, or a switch on "Heredar")
// stay hidden until the user asks for them with "Mostrar más opciones".
const showHidden = ref(false);
const hiddenCount = computed(() => typeDefaultFieldNames.value.size);

// NOTE: a cleared multi-date field is stored as '' (written by ScalarInput's
// removeDateAt), never as []. The save diff (lib/patch.js) treats a string -> []
// change as "no change" and drops it, so the cleared date would come back after
// saving; '' -> string and array -> '' are both diffed correctly.

const eventFieldDefs = computed(() => {
  const hidden = showHidden.value ? new Set() : typeDefaultFieldNames.value;
  const eventFields = eventFieldList.value;
  // `showif` conditions (see lib/showif.js) read the event as it is in effect:
  // its own values, with the group's defaults filling what the event leaves
  // empty (switches included). So a field hidden by a group default still counts
  // for conditions that depend on it (e.g. `sections` with
  // `showif: createPage == true`, also when the group is what turns the page on).
  const scope = mergeTypeDefaults(props.event, props.eventTypes, eventFields);
  return [
    { name: 'id', label: 'Identificador', type: 'uuid', hidden: true }, // just in case
    { name: 'type', label: 'Grupo de eventos', type: 'select', options: { source: props.eventTypesSource } },
    ...eventFields
      .filter((f) => !hidden.has(f.name) && isVisible(f, scope))
      .map(fieldDefFor),
  ];
});

const headerIcon = computed(() => getTypeConfig(props.event.type, props.eventTypes).icon || 'calendar');
</script>

<template>
  <div class="overlay" @click.self="emit('close')">
    <div class="modal">
      <header class="modal-header">
        <div class="title-wrap">
          <span class="type-dot">
            <PeIcon :name="headerIcon" :size="18" color="#fff" />
          </span>
          <h2>{{ event.title || 'Nuevo evento' }}</h2>
        </div>
        <div class="header-actions">
          <button class="close" @click="emit('close')" title="Cerrar">✕</button>
        </div>
      </header>
      <div class="modal-body">
        <section class="event-section">
          <div class="event-fields">
            <template v-for="f in eventFieldDefs" :key="f.name">
              <InheritField
                v-if="f.type === 'boolean'"
                :field="f"
                :container="event"
                :inherited="inheritedFor(f)"
              />
              <FieldRenderer v-else :field="f" :container="event" :key-name="f.name" />
            </template>
          </div>
          <button v-if="hiddenCount" type="button" class="more-options" @click="showHidden = !showHidden">
            {{ showHidden ? 'Mostrar menos opciones' : 'Mostrar más opciones' }}
          </button>
        </section>
      </div>

      <footer class="modal-footer">
        <div class="footer-inner">
          <button class="btn" @click="emit('duplicate')">Duplicar</button>
          <button class="btn btn-danger" @click="emit('remove')">Borrar</button>
          <button class="btn btn-primary" @click="emit('close')">Cerrar</button>
        </div>
      </footer>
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
  align-items: stretch;
  justify-content: stretch;
  z-index: 1000;
  padding: 0;
}
.modal {
  background: var(--pe-panel);
  border-radius: 0;
  width: 100%;
  max-width: none;
  height: 100%;
  max-height: none;
  display: flex;
  flex-direction: column;
  overflow: hidden;
  border: none;
}
.modal-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 12px 18px;
  border-bottom: 1px solid var(--pe-border);
  position: sticky;
  top: 0;
  z-index: 3;
  background: var(--pe-panel);
}
.title-wrap {
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
}
.type-dot {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 30px;
  height: 30px;
  border-radius: 50%;
  background: var(--pe-accent);
  color: #fff;
  flex-shrink: 0;
}
.type-dot :deep(img) {
  filter: brightness(0) invert(1); /* Make icon white on colored background */
}

.modal-header h2 {
  font-size: 16px;
  margin: 0;
  font-weight: 700;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.header-actions {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-shrink: 0;
}
.close {
  border: none;
  background: transparent;
  font-size: 16px;
  cursor: pointer;
  color: var(--pe-muted);
  width: 30px;
  height: 30px;
  border-radius: var(--pe-radius-sm);
}
.close:hover { background: var(--pe-hover); color: var(--pe-text); }

.modal-body {
  overflow-y: auto;
  padding: 18px;
  display: flex;
  flex-direction: column;
  gap: 22px;
  width: 100%;
  max-width: 880px;
  margin: 0 auto;
  box-sizing: border-box;
  flex: 1;
  min-height: 0;
  padding-bottom: 250px;
}

/* ---- footer actions ---- */
.modal-footer {
  flex-shrink: 0;
  border-top: 1px solid var(--pe-border);
  background: var(--pe-panel);
  padding: 12px 18px;
  z-index: 3;
}
.footer-inner {
  max-width: 880px;
  margin: 0 auto;
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}
.btn {
  padding: 8px 14px;
  border-radius: var(--pe-radius-sm);
  border: 1px solid var(--pe-border);
  background: var(--pe-panel);
  color: var(--pe-text);
  font-weight: 600;
  font-size: 13px;
  cursor: pointer;
}
.btn:hover { background: var(--pe-hover); }
.btn-danger {
  border-color: var(--pe-danger-soft);
  background: var(--pe-danger-soft);
  color: var(--pe-danger);
}
.btn-danger:hover { background: var(--pe-danger); color: #fff; }
.btn-primary {
  margin-left: auto;
  border-color: var(--pe-accent);
  background: var(--pe-accent);
  color: #fff;
}
.btn-primary:hover { background: var(--pe-accent-hover); }

.event-section {
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.event-fields {
  display: flex;
  flex-direction: column;
  gap: 14px;
}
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
</style>
