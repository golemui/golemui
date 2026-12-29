import { describe, expect, it, vi } from 'vitest';
import type { AppCatalog } from '../catalog/app-catalog.js';
import type { AppHostEvent } from './app-host-event.js';
import { runApp } from './testing/run-app.js';
import { CATALOG } from './testing/spec-catalog.js';
import { button, input, type Json } from './testing/widgets.js';

const catalog: AppCatalog = {
  ...CATALOG,
  image: { kind: 'display', events: [], props: { src: { type: 'string', format: 'image-url' } } },
};
const COMPUTED = '{{ $form.address }}';
const image = (src: string): Json => ({
  kind: 'display',
  type: 'image',
  uid: 'photo',
  props: { src },
});
const OTHER = 'https://evil.example/a.png';

function open(body: Json[]) {
  const onEvent = vi.fn<(event: AppHostEvent) => void>();
  const app = runApp(
    { formatVersion: 1, start: 'pages.home', pages: { home: { path: '/', body } } },
    { options: { catalog, onEvent, approveChange: () => true } },
  );
  const replace = async (name: string, value: Json) => {
    const operations = [
      {
        op: 'replace',
        path: '/pages/home/body',
        value: body.map((old) => ((old.uid ?? old.path) === name ? value : old)),
      },
    ];
    const result = await app.runtime.applyOperations(operations);
    expect(result.ok ? [] : result.issues).toEqual([]);
    await app.runtime.idle();
  };
  return { ...app, onEvent, replace };
}

describe('a batch of an agent', () => {
  it('makes the value of an input secret when the input is one for a password now', async () => {
    const { page, onEvent, replace } = open([
      input('user'),
      input('code'),
      button('go', { on: { click: 'sent' } }),
    ]);
    page.type('code', 'hunter2');
    page.send('go', 'click');

    await replace('code', input('code', { props: { autocomplete: 'one-time-code' } }));
    page.type('code', 'hunter3');
    page.send('go', 'click');

    expect(onEvent.mock.calls.map(([{ data }]) => data['code'])).toEqual(['hunter2', '[redacted]']);
  });

  it('gives an image issue again only for a new fault', async () => {
    const { page, issues, replace } = open([input('address'), image(COMPUTED), input('note')]);
    page.type('address', OTHER);
    expect(issues.map(({ code }) => code)).toEqual(['ORIGIN_NOT_ALLOWED']);

    await replace('photo', image('/own.png'));
    page.type('note', 'a');
    expect(page.widget('photo').props.src).toBe('/own.png');
    expect(issues).toHaveLength(1);

    await replace('photo', image(COMPUTED));
    expect(page.widget('photo').props.src).toBeUndefined();
    expect(issues).toHaveLength(2);
  });

  it('checks the computed address of an image that the batch adds', async () => {
    const { page, issues, replace } = open([input('address'), input('photo')]);
    page.type('address', OTHER);

    await replace('photo', image(COMPUTED));

    expect(page.widget('photo').props.src).toBeUndefined();
    expect(issues).toMatchObject([{ code: 'ORIGIN_NOT_ALLOWED', path: '/pages/home/body/1' }]);
  });

  it('gives the pointer of now after a batch moved the image', async () => {
    const app = open([input('address'), image(COMPUTED)]);
    const value = [input('first'), input('address'), image(COMPUTED)];
    const operations = [{ op: 'replace', path: '/pages/home/body', value }];
    expect((await app.runtime.applyOperations(operations)).ok).toBe(true);
    app.page.type('address', OTHER);

    expect(app.issues).toMatchObject([{ code: 'ORIGIN_NOT_ALLOWED', path: '/pages/home/body/2' }]);
  });
});
