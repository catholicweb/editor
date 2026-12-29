// Reading and writing, on a place, the value behind one row of the Google Maps / misas.org
// comparison (lib/compare.js keys). name, address and geo are fields of their own; phone, email,
// web and the social networks all live in the place's `social` list, told apart by what they are.
import { contactsOf, network } from './contacts.js';

// The place's own field behind each row. The name row edits the full name.
const OWN = { name: 'fullName', address: 'address', geo: 'geo' };
const text = (e) => String(e?.url ?? e ?? '').trim();

/** 'phone', 'email', 'web', 'facebook'... for an entry of `social`, or ''. */
export function kindOf(entry) {
  const c = contactsOf({ social: [entry] });
  if (c.phones.length) return 'phone';
  if (c.emails.length) return 'email';
  if (c.webs.length) return 'web';
  return c.social.length ? network(c.social[0]) : '';
}

/** What the place itself has for that row (not the shared contact of the Datos tab). */
export function currentValue(place, key) {
  if (OWN[key]) return String(place?.[OWN[key]] ?? '');
  return [].concat(place?.social || []).map(text).filter((e) => kindOf(e) === key).join(', ');
}

/** Sets that row; empty removes it. Other kinds of contact in `social` are left as they are. */
export function applyValue(place, key, value) {
  const v = String(value ?? '').trim();
  if (OWN[key]) {
    if (v) place[OWN[key]] = v;
    else delete place[OWN[key]];
    return;
  }
  const others = [].concat(place.social || []).filter((e) => kindOf(e) !== key);
  const mine = key === 'phone' || key === 'email' ? v.split(/\s*[,;\n]\s*/).filter(Boolean) : v ? [v] : [];
  if (!mine.length && !place.social) return;
  place.social = [...others, ...mine];
}
