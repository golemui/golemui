import { describe, expect, it, vi } from 'vitest';
import type { TestAnswer } from '../testing/run-app.js';
import { lateAnswer } from '../testing/run-app.js';
import { button, input, type Json, repeater } from '../testing/widgets.js';
import { replace, runAgentApp } from './agent.spec.utils.js';

const TYPED = 'pw-4711';
const COPY = {
  effect: 'set',
  path: 'app.copy',
  value: { data: '{{ $event.data }}' },
};
const SAVE = { effect: 'request', request: 'requests.save' };
/** The event of the first button goes to the host, and the second one starts the handler. */
const BUTTONS = [
  button('tell', { on: { click: 'told' } }),
  button('go', { on: { click: 'handlers.copy' } }),
];

const password = (path: string, uid = 'old'): Json =>
  input(path, { uid, props: { autocomplete: 'current-password' } });
const plain = (path: string, uid = 'new', more: Json = {}): Json => input(path, { uid, ...more });
const group = (...children: Json[]): Json => ({
  kind: 'layout',
  type: 'stack',
  uid: 'group',
  children,
});
const list = (...children: Json[]): Json => repeater('list', children, { uid: 'list' });

/**
 * Opens a page with these widgets and the two buttons. The handler copies the data into `app`. With
 * a record, the page gets its first values from the server.
 */
function openPage(body: Json[], steps: Json[] = [COPY], answers: TestAnswer[] = [], record?: Json) {
  const draft = record === undefined ? {} : { draft: { from: 'sources.record' } };
  const app = runAgentApp({
    document: {
      formatVersion: 1,
      start: 'pages.home',
      app: { copy: '' },
      sources: { record: { request: 'requests.load' } },
      handlers: { copy: steps },
      pages: { home: { path: '/', ...draft, body: [...body, ...BUTTONS] } },
    },
    // The page keeps what it has after a save, because the second load does not end.
    answers: { save: answers, load: [record, new Promise(() => undefined)] },
    requests: { save: { invalidates: ['load'] }, load: { readOnly: true } },
  });
  return {
    ...app,
    async change(...next: Json[]) {
      const result = await app.send(replace('/pages/home/body', [...next, ...BUTTONS]));
      expect(result.ok ? [] : result.issues).toEqual([]);
      await app.runtime.idle();
    },
    /** Clicks both buttons, and gives what the host and the step got. */
    async click() {
      app.page.send('tell', 'click');
      app.page.send('go', 'click');
      await app.runtime.idle();
      return JSON.stringify([app.events.at(-1), app.runtime.getAppValues()['copy']]);
    },
  };
}

describe('a password that the user typed before a batch', () => {
  it.each<[string, Json[], Json[], string]>([
    ['the same input with no mark', [password('p')], [plain('p', 'old')], 'old'],
    ['an input with another name', [password('p')], [plain('p')], 'old'],
    ['an input of another type', [password('p')], [plain('p', 'new', { type: 'tags' })], 'old'],
    ['an input in a group', [password('p')], [group(plain('p'))], 'old'],
    ['a row', [list(password('list.items.p'))], [list(plain('list.items.p'))], 'old[0]'],
    ['each row', [password('list.0.p')], [list(plain('list.items.p'))], 'old'],
    [
      'an input for one row',
      [list(password('list.items.p'))],
      [list(plain('list.items.n', 'other')), plain('list.0.p')],
      'old[0]',
    ],
  ])(
    'is in no event and in no step when %s has its place now',
    async (_place, before, after, uid) => {
      const { page, runtime, click, change } = openPage(before);
      if (uid.endsWith(']')) {
        page.addRow('list');
      }
      page.type(uid, TYPED);

      await change(...after);

      // The value is still in the form, so the user sees it.
      expect(JSON.stringify(runtime.getData())).toContain(TYPED);
      const seen = await click();
      expect(seen).not.toContain(TYPED);
      expect(seen.match(/\[redacted\]/g)).toHaveLength(2);
    },
  );

  it.each<[string, Json, Json]>([
    ['another path', password('a.p'), plain('a.q', 'old')],
    ['a path inside the old one', password('a.p'), plain('a.p.q', 'old')],
    ['the path of the object around it', password('a.p'), plain('a', 'old')],
    ['the path of the list around it', password('list.0.p'), plain('list', 'old')],
  ])('goes away with an input that gets %s', async (_path, before, after) => {
    const { page, runtime, change, click } = openPage([before]);
    page.type('old', TYPED);

    await change(after);

    expect(JSON.stringify(runtime.getData())).not.toContain(TYPED);
    expect(await click()).not.toContain(TYPED);
  });

  it.each<[string, Json[], Json[]]>([
    ['an input for the complete list', [list(password('list.items.p'))], [plain('list')]],
    ['the rows', [password('list.0.p')], [list(plain('list.items.p'))]],
  ])(
    'is in no event when it is of the server and %s has its place now',
    async (_, before, after) => {
      const record = { list: [{ id: 1, p: TYPED }] };
      const { runtime, change, click } = openPage(before, [COPY], [], record);
      await runtime.idle();

      await change(...after);

      expect(runtime.getData()).toEqual(record);
      const seen = await click();
      expect(seen).not.toContain(TYPED);
      expect(seen.match(/\[redacted\]/g)).toHaveLength(2);
    },
  );

  it('stays secret after one more batch', async () => {
    const { page, runtime, change, click } = openPage([password('a.p')]);
    page.type('old', TYPED);

    await change(plain('a.p'));
    await change(plain('a.p', 'last'), plain('note'));

    expect(runtime.getData()).toEqual({ a: { p: TYPED }, note: null });
    expect(await click()).not.toContain(TYPED);
  });

  it('is not in the event of the input that has it now', async () => {
    const { page, change, events, runtime } = openPage([password('p')]);
    page.type('old', TYPED);
    await change(plain('p', 'new', { on: { blur: 'left', change: 'changed' } }));

    page.type('new', `${TYPED}-2`);
    page.send('new', 'blur', { value: TYPED });
    await runtime.idle();

    expect(events.map(({ name }) => name)).toEqual(['changed', 'left']);
    expect(JSON.stringify(events)).not.toContain(TYPED);
  });

  it.each<[string, Json[], string, Json[][]]>([
    ['went', [password('p')], 'old', [[plain('note')]]],
    ['went with its row', [list(password('list.items.p'))], 'old[0]', [[plain('note')]]],
    [
      'went before another one came',
      [password('p'), list(password('list.items.p', 'inRow'))],
      'old',
      [[plain('note')], [plain('p'), list(plain('list.items.p', 'newInRow'))]],
    ],
  ])('is in no event after a save when its input %s during the save', async (...values) => {
    const [, before, uid, bodies] = values;
    const { answer, give } = lateAnswer();
    const save = { ...SAVE, args: { data: '{{ $event.data }}' } };
    const { page, runtime, calls, send, events } = openPage(before, [save], [answer], {
      list: [{ id: 1, name: 'a' }],
    });
    await runtime.idle();
    page.type(uid, TYPED);
    page.send('go', 'click');

    for (const body of bodies) {
      await send(replace('/pages/home/body', [...body, ...BUTTONS]));
    }
    give(null);
    await vi.waitFor(() => expect(calls.at(-1)).toMatchObject({ request: 'load' }));
    page.send('tell', 'click');

    expect(JSON.stringify(calls.find(({ request }) => request === 'save')?.args)).toContain(TYPED);
    expect(JSON.stringify(events.at(-1))).not.toContain(TYPED);
  });

  it('is in no later step of a run that waits during the batch', async () => {
    const { answer, give } = lateAnswer();
    const { page, runtime, change } = openPage([password('p')], [SAVE, COPY], [answer]);
    page.type('old', TYPED);
    page.send('go', 'click');

    const changed = change(plain('p'));
    give(null);
    await changed;
    await runtime.idle();

    expect(runtime.getAppValues()['copy']).toEqual({
      data: { p: '[redacted]' },
    });
  });
});

it('hides a typed value from the later steps of a run when a batch makes its input secret', async () => {
  const { answer, give } = lateAnswer();
  const { page, runtime, change, events } = openPage([plain('p')], [SAVE, COPY], [answer]);
  page.type('new', TYPED);
  page.send('tell', 'click');
  page.send('go', 'click');
  expect(events.at(-1)?.data).toEqual({ p: TYPED });

  const changed = change(password('p'));
  give(null);
  await changed;
  await runtime.idle();

  expect(runtime.getAppValues()['copy']).toEqual({ data: { p: '[redacted]' } });
});
