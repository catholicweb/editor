// What misas.org says about a church, in the fields of lib/compare.js.

/** `parish` is the detail; `found` the same church in a search, which has the coordinates. */
export function fromMisas(parish, found) {
  return {
    name: parish.name || '',
    address: typeof parish.address === 'string' ? parish.address : '',
    geo: found ? `${found.lat}, ${found.long}` : undefined,
    phone: String(parish.telephone ?? '').split(/[,;/]| y /).map((n) => n.trim()).filter(Boolean),
    email: String(parish.email ?? '').split(/[,;/\s]+/).filter(Boolean),
    web: parish.web || '',
    facebook: parish.facebook || '',
    youtube: parish.youtube || '',
    instagram: parish.instagram || '',
    twitter: parish.twitter || '',
  };
}
