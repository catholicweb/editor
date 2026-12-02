import { describe, it, expect } from 'vitest';
import { previewOrigin } from '../docs/.vitepress/theme/lib/preview-url.js';

describe('previewOrigin', () => {
  it('falls back to {slug}.parroquia.app when dev.siteurl is missing or blank', () => {
    expect(previewOrigin({}, 'san-pedro')).toBe('https://san-pedro.parroquia.app');
    expect(previewOrigin(null, 'san-pedro')).toBe('https://san-pedro.parroquia.app');
    expect(previewOrigin({ dev: { siteurl: '  ' } }, 'san-pedro')).toBe('https://san-pedro.parroquia.app');
    expect(previewOrigin({}, '')).toBe('https://demo.parroquia.app');
  });
  it('uses dev.siteurl (origin only)', () => {
    expect(previewOrigin({ dev: { siteurl: 'https://www.47herri.org/' } }, 'x')).toBe('https://www.47herri.org');
    expect(previewOrigin({ dev: { siteurl: 'https://example.org/es/inicio?a=1' } }, 'x')).toBe('https://example.org');
  });
  it('adds https:// when the scheme is missing and forces https for remote hosts', () => {
    expect(previewOrigin({ dev: { siteurl: 'example.org' } }, 'x')).toBe('https://example.org');
    expect(previewOrigin({ dev: { siteurl: 'http://example.org' } }, 'x')).toBe('https://example.org');
  });
  it('keeps http for local dev servers', () => {
    expect(previewOrigin({ dev: { siteurl: 'http://localhost:5174' } }, 'x')).toBe('http://localhost:5174');
  });
  it('ignores malformed or non-web values', () => {
    expect(previewOrigin({ dev: { siteurl: 'javascript:alert(1)' } }, 'x')).toBe('https://x.parroquia.app');
    expect(previewOrigin({ dev: { siteurl: 'ftp://example.org' } }, 'x')).toBe('https://x.parroquia.app');
    expect(previewOrigin({ dev: { siteurl: 42 } }, 'x')).toBe('https://x.parroquia.app');
  });
});
