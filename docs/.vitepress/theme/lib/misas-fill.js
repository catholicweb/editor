// The misas.org times published by the last site build.
import { previewOrigin } from './preview-url.js';

/** What the last build published, or null. */
export async function loadMisasCheck(config, slug) {
  try {
    const res = await fetch(`${previewOrigin(config, slug)}/misas-check.json`, { cache: 'no-cache' });
    const data = res.ok ? await res.json() : null;
    // Older files did not say which weeks of the month a Mass is on: fixing from them would be wrong.
    return data?.ok && data.version >= 2 && Array.isArray(data.week) ? data : null;
  } catch {
    return null; // no published check
  }
}
