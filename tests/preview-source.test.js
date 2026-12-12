import { describe, it, expect } from 'vitest';
import { reactive } from 'vue';
import { previewKind } from '../docs/.vitepress/theme/lib/preview-source.js';

const config = reactive({
  info: { places: [{ name: 'A' }] },
  'event-types': { list: [{ id: 'camp', defaults: {} }] },
  calendar: { events: { list: [{ title: 'E' }] } },
  pages: { list: [{ title: 'P' }] },
});

describe('previewKind', () => {
  it('recognises what is being edited', () => {
    expect(previewKind(config, config.info.places[0])).toEqual({ kind: 'place' });
    expect(previewKind(config, config['event-types'].list[0])).toEqual({ kind: 'type' });
    expect(previewKind(config, config['event-types'].list[0].defaults)).toEqual({ kind: 'type-defaults', typeId: 'camp' });
    expect(previewKind(config, config.calendar.events.list[0])).toEqual({ kind: 'event' });
    expect(previewKind(config, config.pages.list[0])).toEqual({ kind: 'page' });
  });
});
