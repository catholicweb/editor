// Deep links: `?edit=<tab>` or `?edit=<tab>.<field>`.
// Every tab (including the built-in «Inscripciones» panel, which has no config.json
// key and renders a custom component) lives in the URL the same way, so reload,
// back/forward and shared links all land on the same tab.

export const REGISTRATIONS_TAB = 'inscripciones';

// -> { kind: 'none' }                       no ?edit= at all
//    { kind: 'registrations' }               the built-in registrations panel
//    { kind: 'entry', entry, fieldName }     a tab from the schema (fieldName may be null)
//    { kind: 'unknown', tabName }            nothing matches
export function resolveDeepLink(editParam, fileIndex = []) {
  if (!editParam) return { kind: 'none' };

  const parts = String(editParam).split('.');
  const tabName = parts[0];
  const fieldName = parts[1] || null;

  if (tabName === REGISTRATIONS_TAB) return { kind: 'registrations' };

  // `tabName` is a tab's name, or a config key as in `source` links (info.places).
  // Several tabs can share a config key (`path:` in pages.yml), so with a field
  // name prefer the tab that actually has that field.
  const candidates = (fileIndex || []).filter((e) => e.contentName === tabName || e.tabPath === tabName);
  const entry =
    (fieldName && candidates.find((e) => (e.fields || []).some((f) => f.name === fieldName))) ||
    candidates.find((e) => e.contentName === tabName) ||
    candidates[0];
  if (!entry) return { kind: 'unknown', tabName };
  // A field with `showIn` is displayed on that tab instead.
  const shownIn = (entry.fields || []).find((f) => f.name === fieldName)?.showIn;
  return { kind: 'entry', entry: fileIndex.find((e) => e.contentName === shownIn) || entry, fieldName };
}
