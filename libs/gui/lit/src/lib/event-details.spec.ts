import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { guiCatalog } from '@golemui/gui-shared/catalog';
import { guiCatalogTexts } from '@golemui/gui-shared/catalog-texts';
import { describe, expect, it } from 'vitest';

/** The call of a component that sends a detail, and the event of the call. */
const DETAIL_CALLS = [
  { event: 'change', call: /\badapter\.onChange(?:<\w+>)?\([^)]/ },
  { event: 'click', call: /\badapter\.emitClick\([^)]/ },
  { event: 'filter', call: /\badapter\.onFilter\([^)]/ },
];

/** The file of the component of each widget type, from the list of the loaders. */
function componentFiles(): Map<string, string> {
  const loaders = readFileSync(join(__dirname, 'widget.loaders.ts'), 'utf8');
  const lines = loaders.matchAll(
    /(\w+): async \(\) =>\s*\(await import\('\.\/components\/([^']+)\.js'\)/g,
  );
  return new Map([...lines].map(([, widgetType = '', name]) => [widgetType, `${name}.ts`]));
}

/** The events that a component sends with a detail, as `table.click`. */
function eventsWithDetail(widgetType: string, file: string): string[] {
  const source = readFileSync(join(__dirname, 'components', file), 'utf8');
  return DETAIL_CALLS.filter(({ call }) => call.test(source)).map(
    ({ event }) => `${widgetType}.${event}`,
  );
}

// The texts are in another package, and no type connects them with the components. The components of
// the other frameworks send the same details.
describe('the details of the events', () => {
  it('have a text in guiCatalogTexts for each one that a component sends, and for no other', () => {
    const files = componentFiles();
    const sent = [...files].flatMap(([widgetType, file]) => eventsWithDetail(widgetType, file));
    const described = Object.entries(guiCatalogTexts.widgets ?? {}).flatMap(
      ([widgetType, { events = {} }]) =>
        Object.keys(events).map((event) => `${widgetType}.${event}`),
    );

    expect([...files.keys()].sort()).toEqual(Object.keys(guiCatalog).sort());
    expect(sent.length).toBeGreaterThan(0);
    expect(described.sort()).toEqual(sent.sort());
  });
});
