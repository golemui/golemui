import { describe, expect, it } from 'vitest';
import type { AppHostEvent } from '../../app-host-event.js';
import { lateAnswer } from '../../testing/run-app.js';
import { button, input, type Json, repeater } from '../../testing/widgets.js';
import { appOf, runHandlers, stepsApp, toast } from '../handlers.spec.utils.js';

describe('the step `toast`', () => {
  it.each<[unknown, string]>([
    ['a text', 'a text'],
    [5, '5'],
    [false, 'false'],
    [null, ''],
  ])('shows the value %j as a text', async (detail, text) => {
    const { page, runtime, toasts } = runHandlers(
      stepsApp([{ effect: 'toast', level: 'warning', text: '{{ $event.detail.value }}' }]),
    );

    page.send('go', 'click', { value: detail });
    await runtime.idle();

    expect(toasts).toEqual([{ level: 'warning', text }]);
  });

  it('waits in the view when the host has no `onToast`', async () => {
    const { page, runtime } = runHandlers(stepsApp([toast('saved')]), {
      options: { onToast: undefined },
    });

    page.send('go', 'click');
    await runtime.idle();

    expect(runtime.view.messages()).toEqual([{ id: '1', level: 'info', text: 'saved' }]);
  });
});

describe('the step `emit`', () => {
  const EMIT = {
    effect: 'emit',
    name: 'picked',
    context: { order: '{{ $sources.orders.data[0] }}', file: '{{ $event.detail.file }}' },
  };

  it('gives the host the name, the values, the data of now, the page, the widget and the row', async () => {
    const { page, runtime, events } = runHandlers(
      appOf(
        [
          input('name'),
          repeater('lines', [button('pick', { on: { click: 'handlers.pick' } })], {
            defaultValue: [{}, {}],
          }),
        ],
        {
          pick: [
            { effect: 'formData', path: 'name', value: 'Ada' },
            { effect: 'emit', name: 'picked', context: { index: '{{ $event.row.index }}' } },
            { effect: 'emit', name: 'plain' },
          ],
        },
      ),
    );

    page.send('pick[1]', 'click', { more: 1 });
    await runtime.idle();

    const place = {
      data: { name: 'Ada', lines: [{}, {}] },
      page: 'pages.home',
      widget: { uid: 'pick', type: 'button' },
      row: { index: 1, indexes: [1], path: 'lines.1' },
    };
    expect(events).toEqual([
      { name: 'picked', payload: { index: 1 }, ...place },
      { name: 'plain', ...place },
    ]);
  });

  it('gives the host its own objects, and a value that is no JSON as it is', async () => {
    const file = new Date(0);
    const first: AppHostEvent[] = [];
    const { page, core, runtime } = runHandlers(
      stepsApp([EMIT, { ...EMIT, name: 'again' }], {
        body: [repeater('lines', [], { defaultValue: [{ a: 1 }] })],
        sources: { orders: { request: 'requests.list' } },
        page: { uses: ['sources.orders'] },
      }),
      {
        requests: { list: { readOnly: true } },
        options: {
          onEvent(event) {
            first.push(structuredClone(event));
            const { order } = event.payload as Json;
            order.id = 'changed';
            (event.data['lines'] as Json)[0].a = 'changed';
            (event.widget as Json).uid = 'changed';
          },
        },
      },
    );
    core.update((state) => ({
      ...state,
      sources: { orders: { status: 'ready', data: [{ id: 1 }] } },
    }));

    page.send('go', 'click', { file });
    await runtime.idle();

    expect(core.getState().sources).toEqual({ orders: { status: 'ready', data: [{ id: 1 }] } });
    expect(first.map(({ payload, data, widget }) => ({ payload, data, widget }))).toEqual([
      {
        payload: { order: { id: 1 }, file },
        data: { lines: [{ a: 1 }] },
        widget: { uid: 'go', type: 'button' },
      },
      {
        payload: { order: { id: 1 }, file },
        data: { lines: [{ a: 1 }] },
        widget: { uid: 'go', type: 'button' },
      },
    ]);
  });

  it('shares nothing with the host, also in an object with a value that is no JSON', async () => {
    const file = new Date(0);
    const { page, runtime, core } = runHandlers(
      stepsApp(
        [
          {
            effect: 'emit',
            name: 'mail',
            context: { mail: { order: '{{ $app.order }}', file: '{{ $event.detail.file }}' } },
          },
        ],
        { app: { order: { id: 1 } } },
      ),
      {
        options: {
          onEvent({ payload }) {
            const { mail } = payload as Json;
            expect(mail.file).toBe(file);
            mail.order.id = 'changed';
          },
        },
      },
    );

    page.send('go', 'click', { file });
    await runtime.idle();

    expect(core.getState().app).toEqual({ order: { id: 1 } });
  });

  describe('for a row, after the user removed another one', () => {
    const LINES = [{ id: 7 }, { id: 8 }, { id: 9 }];
    async function removeDuringRequest(index: number) {
      const late = lateAnswer();
      const app = runHandlers(
        appOf(
          [
            repeater('lines', [input('lines.items.note', { on: { change: 'handlers.pick' } })], {
              defaultValue: LINES,
            }),
          ],
          {
            pick: [
              { effect: 'request', request: 'requests.wait' },
              { effect: 'emit', name: 'picked' },
            ],
          },
        ),
        { answers: { wait: [late.answer] } },
      );
      app.page.type('lines.items.note[1]', 'x');
      app.page.removeRow('lines', index);
      late.give(1);
      await app.runtime.idle();
      return app.events[0];
    }

    it('names the place of the row in the data of now', async () => {
      expect(await removeDuringRequest(0)).toMatchObject({
        data: { lines: [{ id: 8, note: 'x' }, { id: 9 }] },
        row: { index: 0, indexes: [0], path: 'lines.0' },
        widget: { uid: 'lines.items.note', type: 'textinput', path: 'lines.0.note' },
      });
    });

    it('gives the data and the place of the event when the row is gone', async () => {
      expect(await removeDuringRequest(1)).toMatchObject({
        data: { lines: [{ id: 7 }, { id: 8, note: 'x' }, { id: 9 }] },
        row: { index: 1, indexes: [1], path: 'lines.1' },
        widget: { path: 'lines.1.note' },
      });
    });
  });

  it('gives the indexes of now for a row inside a row', async () => {
    const late = lateAnswer();
    const { page, runtime, events } = runHandlers(
      appOf(
        [
          repeater('teams', [
            repeater('teams.items.devs', [
              input('teams.items.devs.items.name', { on: { change: 'handlers.pick' } }),
            ]),
          ]),
        ],
        {
          pick: [
            { effect: 'request', request: 'requests.wait' },
            { effect: 'emit', name: 'picked' },
          ],
        },
      ),
      { answers: { wait: [late.answer] } },
    );
    page.type('teams', [{ devs: [] }, { devs: [{ name: 'Eve' }, { name: 'Ada' }] }]);

    page.send('teams.items.devs.items.name[1][1]', 'change');
    page.removeRow('teams', 0);
    late.give(1);
    await runtime.idle();

    expect(events[0].row).toEqual({ index: 1, indexes: [0, 1], path: 'teams.0.devs.1' });
  });

  it('gives the indexes of the event, also when another repeater shows the same list', async () => {
    const MEMBERS = 'teams.0.members';
    const { page, runtime, events } = runHandlers(
      appOf(
        [
          repeater('teams', [input('teams.items.name')]),
          repeater(MEMBERS, [input(`${MEMBERS}.items.name`, { on: { change: 'handlers.pick' } })]),
        ],
        { pick: [{ effect: 'emit', name: 'picked' }] },
      ),
    );
    page.type('teams', [{ members: [{}, {}, {}] }]);

    page.send(`${MEMBERS}.items.name[2]`, 'change');
    await runtime.idle();

    expect(events[0].row).toEqual({ index: 2, indexes: [2], path: `${MEMBERS}.2` });
  });

  it('waits for the first start of the app, and so does a toast', async () => {
    const { page, runtime, events, texts } = runHandlers(
      stepsApp([{ effect: 'emit', name: 'picked' }, toast('next')]),
      { start: false },
    );

    page.send('go', 'click');
    await runtime.idle();
    expect([events, texts()]).toEqual([[], []]);
    runtime.start();

    expect(events.map(({ name }) => name)).toEqual(['picked']);
    expect(texts()).toEqual(['next']);
  });

  it('gives an issue for a host that throws, and the next step runs', async () => {
    const { page, runtime, issues, texts } = runHandlers(
      stepsApp([{ effect: 'emit', name: 'picked' }, toast('next')]),
      {
        options: {
          onEvent() {
            throw new Error('No');
          },
        },
      },
    );

    page.send('go', 'click');
    await runtime.idle();

    expect(issues).toMatchObject([{ code: 'CALLBACK_FAILED' }]);
    expect(texts()).toEqual(['next']);
  });
});
