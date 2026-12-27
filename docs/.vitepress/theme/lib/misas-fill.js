// Identification happens here, in the editor: on opening, places with coordinates and no
// `misasUri` are matched against the misas.org churches around them. The site build only
// reads the uris saved this way. A value that is already there is never replaced.
import { previewOrigin } from './preview-url.js';
import { searchParishes, getParish, matchParish, parishContacts } from './misas-api.js';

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

export async function fillMisasIds(state) {
  const slug = state.slug;
  const pending = (state.config?.info?.places || []).filter((p) => p && !p.misasUri && p.geo);
  for (const { id, name, geo, misasId } of pending) {
    const [lat, lon] = String(geo).split(',').map((s) => parseFloat(s));
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) continue;
    try {
      const { parishes } = await searchParishes(state.apiBase, lat, lon);
      const match = matchParish({ name, lat, lon, misasId }, parishes);
      if (!match) continue;
      const social = parishContacts(await getParish(state.apiBase, match.uri).catch(() => null));
      // The person may have switched site, or edited the list, while this loaded.
      if (state.slug !== slug || !state.config) return;
      const place = (state.config.info?.places || []).find((p) => (id ? p?.id === id : p?.name === name));
      if (!place || place.misasUri) continue;
      place.misasUri = match.uri;
      if (!place.social?.length && social.length) place.social = social;
    } catch {
      return; // misas.org or the pass-through is not answering: try on the next opening
    }
  }
}
