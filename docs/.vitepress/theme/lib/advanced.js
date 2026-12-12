// `advanced: true` fields stay behind «Mostrar más opciones» (FieldsGroup.vue)
// while they hold no value of their own. A customised one is always shown.
import { defaultForField } from './schema.js';

const isEmpty = (v) => v === undefined || v === null || v === '' || (Array.isArray(v) && !v.length);

// Event editor only. `eventAdvanced: true` makes a field advanced there but not
// in the group's defaults, which reuse the same `event` component. A switch is
// collapsed while unset (inherit) and, if advanced, also while its explicit value
// matches what it would inherit anyway.
export function isCollapsedInEvent(field, event, inherited = false) {
  const advanced = field.advanced || field.eventAdvanced;
  if (field.type === 'boolean') {
    const value = event?.[field.name];
    return typeof value !== 'boolean' || (!!advanced && value === inherited);
  }
  return isCollapsedAdvanced({ ...field, advanced }, event);
}

export function isCollapsedAdvanced(field, container) {
  if (!field.advanced) return false;
  const value = container?.[field.name];
  return isEmpty(value) || JSON.stringify(value) === JSON.stringify(defaultForField(field));
}
