// Fields the comparison lists are filtered by, shared by Google Maps and misas.org and kept in this
// browser. Never saved before: name, address and location. An empty list shows every field.
import { ref, watch } from 'vue';

const KEY = 'compare-fields';
const DEFAULT = ['name', 'address', 'geo'];

function read() {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY));
    if (Array.isArray(saved)) return saved;
  } catch { /* no storage, or not saved yet */ }
  return [...DEFAULT];
}

export const onlyFields = ref(read());
watch(onlyFields, (fields) => {
  try { localStorage.setItem(KEY, JSON.stringify(fields)); } catch { /* no storage */ }
}, { deep: true });
