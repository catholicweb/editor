// Comparing contact details and addresses without caring how they are written.
const plain = (v) => String(v ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

/** Last 9 digits: spaces, punctuation and a missing +34 do not matter. */
export const phone = (v) => String(v ?? '').replace(/\D/g, '').slice(-9);

/** Without protocol, www, query (tracking) or a leading language folder. */
export function web(v) {
  let s = String(v ?? '').trim().toLowerCase().replace(/^https?:\/\//, '').replace(/^www\./, '').replace(/#.*$/, '').replace(/^x\.com(?=\/|$)/, 'twitter.com').replace(/^fb\.com(?=\/|$)/, 'facebook.com');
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

const HOSTS = { facebook: /^(facebook\.[a-z.]+|fb\.com|fb\.me)$/, instagram: /^instagram\.com$/, youtube: /^(youtube\.com|youtu\.be)$/, twitter: /^(twitter\.com|x\.com)$/ };
const LABEL = /^(e-?mail|correo|tel[eé]fono|tel|tfno|tlf|m[oó]vil|whatsapp|mailto)\.?\s*:\s*/i;
const PHONE = /^\+?[\d\s().-]{9,}$/;

/** 'facebook', 'youtube'... for a link to a social network, else ''. */
export function network(link) {
  const host = String(link ?? '').trim().toLowerCase().replace(/^https?:\/\//, '').split(/[/?#:]/)[0].replace(/^(www|m)\./, '');
  return Object.keys(HOSTS).find((k) => HOSTS[k].test(host)) || '';
}

// «948 12 34 56 / 600 11 22 33» is two phones. Anything else stays whole.
function entries(value) {
  const text = String(value?.url ?? value).trim().replace(LABEL, '');
  const parts = text.split(/\s*(?:[/;,|]| y | - )\s*/);
  return parts.length > 1 && parts.every((p) => PHONE.test(p) && phone(p).length === 9) ? parts : [text];
}

/** The entries of a place's `social` list, by kind. */
export function contactsOf(place) {
  const all = [].concat(place?.social || []).flatMap(entries).filter(Boolean);
  const phones = all.filter((c) => PHONE.test(c));
  const emails = all.filter((c) => /^[^\s/]+@[^\s/]+\.\w+$/.test(c));
  const links = all.filter((c) => !emails.includes(c) && /^(https?:\/\/)?[^\s@/]+\.[a-z]{2,}([/?#]|$)/i.test(c));
  return { phones, emails, webs: links.filter((c) => !network(c)), social: links.filter((c) => network(c)) };
}
