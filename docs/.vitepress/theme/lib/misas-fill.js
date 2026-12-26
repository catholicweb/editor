// Fills each place's empty `misasId` with the parish the last build matched.
// Never replaces a value that is already there.
import { previewOrigin } from './preview-url.js';
import { compareWithMisas } from './misas-compare.js';

export async function loadMisasCheck(config, slug) {
  try {
    const res = await fetch(`${previewOrigin(config, slug)}/misas-check.json`, { cache: 'no-cache' });
    const data = res.ok ? await res.json() : null;
    return data?.ok && Array.isArray(data.week) ? data : null;
  } catch {
    return null; // no published check
  }
}

export async function fillMisasIds(state) {
  const slug = state.slug;
  const check = await loadMisasCheck(state.config, slug);
  // The person may have switched site or logged out while it loaded.
  if (!check || state.slug !== slug || !state.config) return;
  for (const { place, misasId } of compareWithMisas(state.config, check).ids) place.misasId = misasId;
}
