import { describe, it, expect, vi, afterEach } from 'vitest';
import { choiceQuestions, choiceCounts, choiceLine, parseOption, optionGroups, toggleChip, passesChips, NONE, getEditLink, groupByEvent, matches, uniqueEmails, toCsv, printHtml, fileSafe } from '../docs/.vitepress/theme/lib/registrations.js';

const item = (o = {}) => ({
  id: 'x', event: 'camp', eventLabel: 'Campamento', createdAt: 1_700_000_000_000, name: 'Ana Pérez',
  phone: '600111222', email: 'Ana@Example.com', people: 4, notes: 'Alergia a la nuez', ...o,
});

describe('groupByEvent', () => {
  it('groups by event, totals people, sorts groups by label and rows by date', () => {
    const g = groupByEvent([
      item({ id: '1', event: 'b', eventLabel: 'Retiro', people: 2, createdAt: 30 }),
      item({ id: '2', event: 'a', eventLabel: 'Catequesis', people: 3, createdAt: 20 }),
      item({ id: '3', event: 'b', eventLabel: 'Retiro', people: 5, createdAt: 10 }),
    ]);
    expect(g.map((x) => [x.label, x.count, x.people])).toEqual([['Catequesis', 1, 3], ['Retiro', 2, 7]]);
    expect(g[1].items.map((i) => i.id)).toEqual(['3', '1']);
  });
  it('handles empty input', () => expect(groupByEvent(undefined)).toEqual([]));
});

describe('matches', () => {
  it('ignores case and accents, searches notes too', () => {
    expect(matches(item(), 'perez')).toBe(true);
    expect(matches(item(), 'ALERGIA')).toBe(true);
    expect(matches(item(), 'zzz')).toBe(false);
    expect(matches(item(), '  ')).toBe(true);
  });
});

describe('uniqueEmails', () => {
  it('lowercases and dedupes', () => {
    expect(uniqueEmails([item(), item({ email: 'ana@example.com ' }), item({ email: 'b@x.org' }), item({ email: '' })])).toEqual(['ana@example.com', 'b@x.org']);
  });
});

describe('toCsv', () => {
  it('starts with a BOM, uses ; and quotes cells that need it', () => {
    const csv = toCsv([item({ notes: 'dice "hola"; y\nadiós' })]);
    expect(csv.startsWith('\ufeffEvento;Alta;Responsable;Teléfono;Email;Personas;Observaciones\r\n')).toBe(true);
    expect(csv).toContain('"dice ""hola""; y\nadiós"');
  });
  it('defuses spreadsheet formulas', () => {
    expect(toCsv([item({ name: '=HYPERLINK("x")' })])).toContain(`"'=HYPERLINK(""x"")"`);
  });
});

describe('printHtml', () => {
  it('escapes personal data and shows the totals', () => {
    const html = printHtml(groupByEvent([item({ name: '<script>alert(1)</script>', notes: '<b>x</b>' })]), { title: 'T <i>' });
    expect(html).not.toContain('<script>alert');
    expect(html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
    expect(html).toContain('&lt;b&gt;x&lt;/b&gt;');
    expect(html).toContain('T &lt;i&gt;');
    expect(html).toContain('4 personas · 1 inscripciones');
  });
  it('says so when there is nothing to print', () => expect(printHtml([])).toContain('No hay inscripciones.'));
});

describe('fileSafe', () => {
  it('makes a safe file name', () => {
    expect(fileSafe('Catequesis: ¡1a sesión!')).toBe('catequesis-1a-sesion');
    expect(fileSafe('???')).toBe('inscripciones');
  });
});

describe('getEditLink', () => {
  afterEach(() => vi.unstubAllGlobals());
  it('asks the API with the editor token and returns the link', async () => {
    const f = vi.fn(async () => Response.json({ ok: true, link: 'https://demo.parroquia.app/?edit=a.b' }));
    vi.stubGlobal('fetch', f);
    expect(await getEditLink('https://api.parroquia.app/', 'demo', 'tok', 'abc')).toBe('https://demo.parroquia.app/?edit=a.b');
    expect(f.mock.calls[0][0]).toBe('https://api.parroquia.app/sites/demo/registrations/abc/edit-link');
    expect(f.mock.calls[0][1].headers).toEqual({ Authorization: 'Bearer tok' });
  });
  it('throws on an HTTP error or a non-https link', async () => {
    vi.stubGlobal('fetch', async () => Response.json({ error: 'not found' }, { status: 404 }));
    await expect(getEditLink('', 'demo', 't', 'x')).rejects.toThrow(/not found/);
    vi.stubGlobal('fetch', async () => Response.json({ ok: true, link: 'javascript:alert(1)' }));
    await expect(getEditLink('', 'demo', 't', 'x')).rejects.toThrow();
  });
});

describe('choice question counts (people, not registrations)', () => {
  const config = {
    calendar: { events: { list: [{ id: 'e1', customFields: [{ id: 'q1', label: 'Talla', kind: 'choice', options: 'S\nM\n L \n' }, { id: 'q2', label: 'Nota', kind: 'text' }] }] } },
    'event-types': { list: [{ id: 't', defaults: { customFields: [{ id: 'q3', label: 'Comida', kind: 'choice', options: 'Carne\nPescado' }] } }] },
  };
  const ans = (id, value) => ({ id, label: id, value });
  const reg = (people, ...extra) => ({ people, extra });

  it('reads only the choice questions, from events and event types', () => {
    const q = choiceQuestions(config);
    expect([...q.keys()]).toEqual(['q1', 'q3']);
    expect(q.get('q1')).toEqual({ label: 'Talla', options: ['S', 'M', 'L'] });
    expect(choiceQuestions(undefined).size).toBe(0);
  });

  it('adds up the number of people of each registration that picked the option', () => {
    const items = [reg(4, ans('q1', 'M')), reg(2, ans('q1', 'M')), reg(3, ans('q1', 'S'), ans('q2', 'x')), reg(5)];
    const [c] = choiceCounts(items, choiceQuestions(config));
    expect(c).toMatchObject({ id: 'q1', label: 'Talla', none: 5, noneRegistrations: 1 });
    expect(c.options).toEqual([
      { value: 'S', count: 3, registrations: 1 },
      { value: 'M', count: 6, registrations: 2 },
      { value: 'L', count: 0, registrations: 0 },
    ]);
    expect(choiceLine(c)).toBe('Talla: S 3 · M 6 · L 0 · sin responder 5');
  });

  it('counts a registration without a valid number of people as one person', () => {
    const [c] = choiceCounts([{ extra: [ans('q1', 'S')] }, reg('x', ans('q1', 'S'))], choiceQuestions(config));
    expect(c.options[0]).toMatchObject({ value: 'S', count: 2, registrations: 2 });
  });

  it('keeps answers of options that no longer exist, and skips unanswered questions', () => {
    const q = choiceQuestions(config);
    expect(choiceCounts([reg(2, ans('q1', 'XL'))], q)[0].options.at(-1)).toMatchObject({ value: 'XL', count: 2 });
    expect(choiceCounts([reg(1), reg(1, ans('q2', 'x'))], q)).toEqual([]);
    expect(choiceCounts([reg(1, ans('q1', true))], q)).toEqual([]); // not a text answer
  });

  it('shows the counts in the printed sheet', () => {
    const g = { ...groupByEvent([{ id: 'x', event: 'a', eventLabel: 'Camp', createdAt: 1, name: 'Ana', phone: '1', email: 'a@b.c', people: 4, extra: [ans('q1', 'M')] }])[0] };
    g.choices = choiceCounts(g.items, choiceQuestions(config));
    expect(printHtml([g])).toContain('Talla: S 0 · M 4 · L 0');
  });
});
