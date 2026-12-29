import { describe, expect, it, vi } from 'vitest';
import { lateAnswer } from '../testing/run-app.js';
import { button, input, type Json, repeater } from '../testing/widgets.js';
import { replace, runAgentApp } from './agent.spec.utils.js';

const GO = button('go', { on: { click: 'handlers.save' } });
const RECORD = {
  title: 'old',
  address: { city: 'Paris', zip: '1' },
  lines: [{ id: 1, name: 'pen', price: 1 }],
};
const lines = (...columns: Json[]) =>
  repeater('lines', [input('lines.items.name', { uid: 'name' }), ...columns], { uid: 'lines' });
const price = input('lines.items.price', { uid: 'price' });
const title = input('title');

/** Opens a page with a record whose button sends some values, and types one of them. */
async function openPage(body: Json[], args: Json) {
  const { answer, give } = lateAnswer();
  const secondLoad = lateAnswer();
  const app = runAgentApp({
    document: {
      formatVersion: 1,
      start: 'pages.home',
      sources: { record: { request: 'requests.load' } },
      handlers: {
        save: [{ effect: 'request', request: 'requests.save', args }],
        write: [
          {
            effect: 'formData',
            path: 'lines',
            value: [
              { id: 1, name: 'pen', price: 99 },
              { name: 'ink', price: 5 },
            ],
          },
        ],
      },
      pages: {
        home: {
          path: '/',
          draft: { from: 'sources.record' },
          body: [...body, GO, button('write', { on: { click: 'handlers.write' } })],
        },
      },
    },
    answers: { save: [answer], load: [RECORD, secondLoad.answer] },
    requests: { save: { invalidates: ['load'] }, load: { readOnly: true } },
  });
  await app.runtime.idle();
  const change = (...next: Json[]) => app.send(replace('/pages/home/body', [...next, GO]));
  return { ...app, give, giveSecondLoad: secondLoad.give, change };
}

describe('a save that ends after a batch', () => {
  it.each<[string, Json[], string, Json, Json[], (data: Json) => Json]>([
    [
      'one value',
      [title],
      'title',
      { title: '{{ $event.data.title }}' },
      [input('note')],
      (data) => data.title,
    ],
    [
      'a part of a group',
      [input('address.city')],
      'address.city',
      { city: '{{ $event.data.address.city }}' },
      [title],
      (data) => data.address.city,
    ],
    [
      'a column',
      [lines(price)],
      'price[0]',
      { price: '{{ $event.data.lines[0].price }}' },
      [lines()],
      (data) => data.lines[0].price,
    ],
  ])(
    'leaves the text of %s whose input the batch removed to the load after it',
    async (_what, body, uid, args, next, valueOf) => {
      const app = await openPage(body, args);
      const { runtime, page, change, give, giveSecondLoad, questions, calls } = app;
      page.type(uid, 'typed');
      const saved = runtime.getData();
      page.send('go', 'click');

      await change(...next);
      give(null);
      await vi.waitFor(() => expect(calls.at(-1)).toMatchObject({ request: 'load' }));
      expect(valueOf(runtime.getData())).toEqual(valueOf(RECORD));

      giveSecondLoad(saved);
      await vi.waitFor(() => expect(valueOf(runtime.getData())).toBe('typed'));
      // Nothing is unsaved, so the next batch can lose nothing.
      await change(input('other'));
      const kinds = questions.map(({ reasons }) => reasons.map(({ kind }) => kind));
      expect(kinds.map((each) => each.includes('typedText'))).toEqual([true, false]);
    },
  );

  it('keeps the values that a step wrote and that no input edits', async () => {
    const { runtime, page, give, calls } = await openPage([title, lines()], {
      title: '{{ $event.data.title }}',
    });
    page.send('write', 'click');
    page.type('title', 'typed');
    const data = runtime.getData();

    page.send('go', 'click');
    give(null);
    await vi.waitFor(() => expect(calls.at(-1)).toMatchObject({ request: 'load' }));

    expect(runtime.getData()).toEqual(data);
  });
});
