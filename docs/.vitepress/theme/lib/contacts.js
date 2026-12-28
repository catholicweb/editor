// Comparing contact details and addresses without caring how they are written.
const plain = (v) => String(v ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

/** Last 9 digits: spaces, punctuation and a missing +34 do not matter. */
export const phone = (v) => String(v ?? '').replace(/\D/g, '').slice(-9);

/** Without protocol, www, query (tracking) or a leading language folder. */
export function web(v) {
  let s = String(v ?? '').trim().toLowerCase().replace(/^https?:\/\//, '').replace(/^www\./, '').replace(/#.*$/, '');
  if (!/(profile\.php|\/watch)\?/.test(s)) s = s.replace(/\?.*$/, '');
  return s.replace(/^([^/]+)\/(es|eu|en|ca|gl|fr)(-[a-z]{2})?(?=\/|$)/, '$1').replace(/\/+$/, '');
}

const SHORT = { c: 'calle', cl: 'calle', pl: 'plaza', pza: 'plaza', plz: 'plaza', av: 'avenida', avda: 'avenida', ctra: 'carretera' };
const words = (v) => plain(v).split(/[^a-z0-9]+/).filter((w) => w && w !== 'espana' && w !== 'spain').map((w) => SHORT[w] || w);

/** Every word of our address is in theirs. */
export function sameAddress(ours, theirs) {
  const there = new Set(words(theirs));
  return words(ours).every((w) => there.has(w));
}

const SOCIAL = /facebook|instagram|youtube|twitter|(^|\/|\.)x\.com/i;

/** The entries of a place's `social` list, by kind. */
export function contactsOf(place) {
  const all = [].concat(place?.social || []).map((c) => String(c?.url ?? c).trim().replace(/^(tel|mailto):/i, '')).filter(Boolean);
  const phones = all.filter((c) => /^\+?[\d\s().-]{9,}$/.test(c));
  const emails = all.filter((c) => /^[^\s/]+@[^\s/]+\.\w+$/.test(c));
  const links = all.filter((c) => !emails.includes(c) && /^(https?:\/\/)?[^\s@/]+\.[a-z]{2,}([/?#]|$)/i.test(c));
  return { phones, emails, webs: links.filter((c) => !SOCIAL.test(c)), social: links.filter((c) => SOCIAL.test(c)) };
}

/**
 * Whether their value is worth reporting. `own` are the place's contacts and `general` the
 * site's (Datos tab): either one is a match. A missing value on their side is reported for the
 * general ones only when the site has a single place, or every chapel would be flagged.
 */
export function differs(there, own, general, single, norm) {
  if (String(there ?? '').trim()) return ![...own, ...general].some((o) => norm(o) === norm(there));
  return own.length > 0 || (single && general.length > 0);
}

/** Where a misas.org parish and our data differ: [{ label, here, there, ours }]. */
export function misasContactDiffs(place, parish, site = '', info = {}, single = false) {
  const mine = contactsOf(place);
  const general = contactsOf(info);
  const out = [];
  const add = (label, ours, theirs) => {
    out.push({ label, ours: ours.join(', '), here: ours.join(', ') || 'nada', there: String(theirs ?? '').trim() || 'nada' });
  };
  const check = (label, own, common, theirs, norm) => {
    if (differs(theirs, own, common, single, norm)) add(label, own.length ? own : common, theirs);
  };
  const numbers = String(parish.telephone ?? '').split(/[,;/]| y /).filter((n) => phone(n));
  const known = [...mine.phones, ...general.phones].map(phone);
  if (!numbers.some((n) => known.includes(phone(n)))) check('Teléfono', mine.phones, general.phones, parish.telephone, phone);
  check('Email', mine.emails, general.emails, parish.email, plain);
  // Ours is the generated page; a website listed by hand is accepted too.
  const webs = [site, ...mine.webs, ...general.webs].filter(Boolean);
  const theirWeb = String(parish.web ?? '').trim();
  if (theirWeb ? !webs.some((w) => web(w) === web(theirWeb)) : site || mine.webs.length) add('Web', site ? [site] : mine.webs, theirWeb);
  for (const [label, k] of [['Facebook', 'facebook'], ['YouTube', 'youtube'], ['Instagram', 'instagram'], ['Twitter', 'twitter']]) {
    const of = (list) => list.filter((s) => s.toLowerCase().includes(k));
    check(label, of(mine.social), of(general.social), parish[k], web);
  }
  const address = typeof parish.address === 'string' ? parish.address.trim() : '';
  const ours = String(place.address ?? '').trim();
  if (address && (!ours || !(sameAddress(ours, address) || sameAddress(address, ours)))) add('Dirección', ours ? [ours] : [], address);
  return out;
}
