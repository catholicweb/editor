// Google Maps: the calls (through config-api) and its answer in the fields of lib/compare.js.
// The Places API has no email nor social links, so those are left out: "cannot tell".

export function fromGoogle(g) {
  return {
    name: g.displayName?.text || '',
    address: g.formattedAddress || '',
    geo: g.location ? `${g.location.latitude}, ${g.location.longitude}` : '',
    phone: g.nationalPhoneNumber || '',
    web: g.websiteUri || '',
  };
}

export async function googleGet({ apiBase, slug, editorToken }, path, params) {
  const base = String(apiBase || 'https://api.parroquia.app').replace(/\/+$/, '');
  const res = await fetch(`${base}/sites/${encodeURIComponent(slug)}/google/${path}?${new URLSearchParams(params)}`, {
    headers: { Authorization: `Bearer ${editorToken}` },
    signal: AbortSignal.timeout(10000),
  });
  if (!res.ok) throw new Error(res.status === 503 ? 'La comparación con Google aún no está configurada.' : 'No se ha podido consultar Google Maps.');
  return res.json();
}

/** The id of the only church of that name at that spot, or ''. Only used when a place is added. */
export async function findGoogleId(session, name, lat, lon) {
  const { places } = await googleGet(session, 'find', { name, lat, lon });
  return places.length === 1 ? places[0].id : '';
}
