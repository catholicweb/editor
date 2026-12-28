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

/** Where a misas.org parish and our contacts differ: [{ label, here, there, ours }]. */
export function misasContactDiffs(place, parish, site = '') {
  const mine = contactsOf(place);
  const out = [];
  const add = (label, ours, theirs, norm) => {
    const there = String(theirs ?? '').trim();
    if (there ? ours.some((o) => norm(o) === norm(there)) : !ours.length) return;
    out.push({ label, ours: ours.join(', '), here: ours.join(', ') || 'nada', there: there || 'nada' });
  };
  const numbers = String(parish.telephone ?? '').split(/[,;/]| y /).filter((n) => phone(n));
  if (!numbers.some((n) => mine.phones.some((m) => phone(m) === phone(n)))) add('Teléfono', mine.phones, parish.telephone, phone);
  add('Email', mine.emails, parish.email, plain);
  // Ours is the generated page; a website listed by hand on the place is accepted too.
  if (!mine.webs.some((w) => web(w) === web(parish.web))) add('Web', site ? [site] : mine.webs, parish.web, web);
  // Networks are only reported when misas.org has one that we lack.
  for (const [label, k] of [['Facebook', 'facebook'], ['YouTube', 'youtube'], ['Instagram', 'instagram'], ['Twitter', 'twitter']]) {
    if (String(parish[k] ?? '').trim()) add(label, mine.social.filter((s) => s.toLowerCase().includes(k)), parish[k], web);
  }
  return out;
}
