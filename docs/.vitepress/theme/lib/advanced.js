// `advanced: true` fields stay behind «Mostrar más opciones» (FieldsGroup.vue)
// while they hold no value of their own. A customised one is always shown.
import { defaultForField } from './schema.js';

const isEmpty = (v) => v === undefined || v === null || v === '' || (Array.isArray(v) && !v.length);

export function isCollapsedAdvanced(field, container) {
  if (!field.advanced) return false;
  if (field.advanced === 'always') return true; // stays folded away even when it has a value
  const value = container?.[field.name];
  return isEmpty(value) || JSON.stringify(value) === JSON.stringify(defaultForField(field));
}
