// Fills each place's empty `misasUri` (and contact list) with what the last build found.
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
  for (const { place, misasUri, social } of compareWithMisas(state.config, check).ids) {
    place.misasUri = misasUri;
    if (!place.social?.length && social?.length) place.social = [...social];
  }
}
