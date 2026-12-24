import { describe, expect, it } from 'vitest';
import { runApp } from './run-app.js';
import { button, repeater, text } from './widgets.js';

const PICK = { on: { click: 'picked' } };

function runWidgets() {
  return runApp({
    formatVersion: 1,
    start: 'pages.home',
    pages: {
      home: {
        path: '/',
        body: [
          text('chart', '', PICK),
          button('quiet'),
          repeater('lines', [text('table', '', PICK)], { defaultValue: [{}, {}] }),
        ],
      },
    },
  });
}

describe('`send()` of a form in a spec', () => {
  it('sends the event of a widget that only shows data, also in a row', () => {
    const { page, events } = runWidgets();

    page.send('chart', 'click', { index: 5 });
    page.send('table[1]', 'click');

    expect(events).toMatchObject([
      { name: 'picked', detail: { index: 5 }, widget: { uid: 'chart', type: 'text' } },
      { name: 'picked', row: { index: 1, path: 'lines.1' }, widget: { uid: 'table' } },
    ]);
  });

  it('sends nothing for an event that the widget does not name', () => {
    const { page, events, issues } = runWidgets();

    page.send('quiet', 'click');

    expect([events, issues]).toEqual([[], []]);
  });

  it.each(['chrt', 'table', 'table[2]'])('throws for `%s`, which is not on the screen', (uid) => {
    const { page } = runWidgets();
    expect(() => page.send(uid, 'click')).toThrow(`The screen has no widget "${uid}".`);
  });
});
