// The website of a place is its page on the site being edited.
import { previewOrigin } from './preview-url.js';

/** { place name: path } as the last build published it, or null. */
export async function loadPlacePages(config, slug) {
  try {
    const res = await fetch(`${previewOrigin(config, slug)}/place-pages.json`, { cache: 'no-cache' });
    return res.ok ? await res.json() : null;
  } catch {
    return null;
  }
}

/** Places without a page of their own get the home page; '' while the paths are unknown. */
export const siteWeb = (config, slug, pages, place) => (pages ? previewOrigin(config, slug) + (pages[place.name] || '/') : '');
