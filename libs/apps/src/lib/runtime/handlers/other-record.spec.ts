import { describe, expect, it } from 'vitest';
import type { JsonObject } from '../../format/json-value.js';
import type { RuntimeCore, SourceState } from '../runtime-core.js';
import { lateAnswer, type LateAnswer, type RunAppSetup } from '../testing/run-app.js';
import { button, input, type Json, text } from '../testing/widgets.js';
import {
  appOf,
  hostRequests,
  openPage,
  promisesDone,
  routesWith,
  runHandlers,
  show,
  toast,
} from './handlers.spec.utils.js';

const WAIT: Json = { effect: 'request', request: 'requests.wait' };
const TO_LIST: Json = { effect: 'navigate', page: 'pages.list' };

const GO = button('go', { on: { click: 'handlers.go' } });

/** A page whose draft shows the customer of `$app.id`. */
function customerApp(steps: Json[], more: Json): Json {
  return appOf(
    [input('name'), input('city'), text('note', ''), GO],
    { go: steps },
    {
      app: { id: 1 },
      sources: { customer: { request: 'requests.get', args: { id: '{{ $app.id }}' } } },
      page: { draft: { from: 'sources.customer', leave: 'discard' } },
      pages: { list: { path: '/list', body: [] } },
      dialogs: { info: { body: [] } },
      ...more,
    },
  );
}

/**
 * Starts an app whose source has no data directly after a new `$app.id`, as the real one. `load()`
 * gives the customer of now.
 */
function openCustomer(steps: Json[], setup: RunAppSetup = {}, more: Json = {}) {
  const records = new Map<unknown, SourceState>();
  let loads = 0;
  let id: unknown;
  let record: SourceState = { status: 'loading' };
  const app = runHandlers(customerApp(steps, more), {
    requests: { get: { readOnly: true } },
    ...setup,
    parts: {
      sources: (core) => ({
        ...hostRequests(core),
        recordsFor(state) {
          if (state.app['id'] !== id) {
            id = state.app['id'];
            record = { status: 'loading' };
          }
          const known = records.get(record) ?? { customer: record };
          records.set(record, known as SourceState);
          return known as never;
        },
      }),
      ...setup.parts,
    },
  });
  const load = () => {
    loads += 1;
    const data = { id, name: `Customer ${id}`, city: 'Berlin', loads };
    record = { status: 'ready', data: data as JsonObject };
    app.core.update((state) => ({ ...state }));
  };
  load();
  return {
    ...app,
    load,
    warnings: () =>
      app.issues.map(({ message }) => message.replace(/ of the handler.*because/, '')),
  };
}

const showId = (core: RuntimeCore, id: number) =>
  core.update((state) => ({ ...state, app: { id } }));

describe('a run whose page shows another record now', () => {
  it.each<[string, Json]>([
    ['formData', { effect: 'formData', path: 'name', value: 'Wrong' }],
    ['formErrors', { effect: 'formErrors', issues: { name: 'Wrong' } }],
    ['formProp', { effect: 'formProp', uid: 'note', prop: 'value', value: 'Wrong' }],
    ['navigate', TO_LIST],
    ['openDialog', { effect: 'openDialog', dialog: 'dialogs.info' }],
  ])('does nothing for `%s`, also when the first record came back', async (effect, step) => {
    for (const ids of [[2], [2, 1]]) {
      const late = lateAnswer();
      const app = openCustomer([WAIT, step, toast('next')], { answers: { wait: [late.answer] } });

      app.page.send('go', 'click');
      for (const id of ids) {
        showId(app.core, id);
        app.load();
      }
      late.give(1);
      await app.runtime.idle();

      expect(app.warnings()).toEqual([`The step "${effect}" its page, dialog or record is gone.`]);
      expect(app.texts()).toEqual(['next']);
      expect(app.runtime.getData()).toMatchObject({ name: `Customer ${ids[ids.length - 1]}` });
      expect(app.page.messages('name')).toEqual([]);
      expect(app.page.widget('note').props['value']).toBe('');
      expect(app.core.getState()).toMatchObject({ page: { id: 'home' }, dialog: null });
    }
  });

  it('reads the source of the old record', async () => {
    const late = lateAnswer();
    const app = openCustomer([WAIT, show('$sources.customer.data.name')], {
      answers: { wait: [late.answer] },
    });

    app.page.send('go', 'click');
    showId(app.core, 2);
    app.load();
    late.give(1);
    await app.runtime.idle();

    expect(app.texts()).toEqual(['"Customer 1"']);
  });

  it('reads the source of the new record in a dialog that is still open', async () => {
    const late = lateAnswer();
    const app = openCustomer(
      [WAIT, show('$sources.customer.data.name')],
      { answers: { wait: [late.answer] } },
      { dialogs: { info: { uses: ['sources.customer'], body: [GO] } } },
    );
    void app.core.parts.dialogs.open('info', app.core.getState().page, { context: {} });

    app.dialog.send('go', 'click');
    showId(app.core, 2);
    app.load();
    late.give(1);
    await app.runtime.idle();

    expect(app.texts()).toEqual(['"Customer 2"']);
  });

  it('stays with the old record after its own step `set`, when the user chose another one', async () => {
    const late = lateAnswer();
    const app = openCustomer(
      [
        WAIT,
        { effect: 'set', path: 'app.id', value: 3 },
        { effect: 'formData', path: 'name', value: 'Wrong' },
        show('$sources.customer.data.name'),
        TO_LIST,
      ],
      { answers: { wait: [late.answer] } },
    );

    app.page.send('go', 'click');
    showId(app.core, 2);
    app.load();
    late.give(1);
    await app.runtime.idle();
    app.load();

    expect(app.runtime.getAppValues()).toEqual({ id: 3 });
    expect(app.runtime.getData()).toMatchObject({ name: 'Customer 3' });
    expect(app.texts()).toEqual(['"Customer 1"']);
    expect(app.warnings()).toHaveLength(2);
    expect(app.core.getState().page.id).toBe('home');
  });

  it('lets the same handler start for the new record at once', async () => {
    const late = lateAnswer();
    const app = openCustomer([WAIT], { answers: { wait: [late.answer, 1] } });

    app.page.send('go', 'click');
    showId(app.core, 2);
    app.load();
    app.page.send('go', 'click');
    app.page.send('go', 'click');
    late.give(1);
    await app.runtime.idle();

    expect(app.calls).toHaveLength(2);
  });

  it.each<[string, (core: RuntimeCore) => void, number]>([
    ['nothing about another record', (core) => showId(core, 2), 0],
    ['a success after the page is gone', (core) => openPage(core, 'list'), 1],
  ])('tells the routes %s', async (_name, leave, count) => {
    const saved: string[] = [];
    const late = lateAnswer();
    const app = openCustomer([WAIT], {
      answers: { wait: [late.answer] },
      parts: routesWith(() => ({ requestSucceeded: ({ key }) => saved.push(key) })),
    });

    app.page.send('go', 'click');
    leave(app.core);
    late.give(1);
    await app.runtime.idle();

    expect(saved).toHaveLength(count);
  });
});

describe('a run that shows another record itself', () => {
  it.each<Json>([
    { effect: 'set', path: 'app.id', value: 2 },
    { effect: 'navigate', page: 'pages.home', params: { id: 2 } },
  ])('goes on with the new record after %j', async (showOther) => {
    const app = openCustomer(
      [
        showOther,
        WAIT,
        { effect: 'formProp', uid: 'note', prop: 'value', value: 'New' },
        show('$sources.customer.data.name'),
        TO_LIST,
      ],
      {
        answers: {
          wait: [
            () => {
              app.load();
              return 1;
            },
          ],
        },
        parts: routesWith((core) => ({
          navigate(id, { params = {} }) {
            if (id === 'home') {
              showId(core, params['id'] as number);
            } else {
              openPage(core, id);
            }
            return Promise.resolve(true);
          },
        })),
      },
      // The start page of an app has no param.
      {
        start: 'pages.list',
        page: { path: '/customers/:id', draft: { from: 'sources.customer', leave: 'discard' } },
      },
    );
    openPage(app.core, 'home', { id: '1' });

    app.page.send('go', 'click');
    await promisesDone();
    await app.runtime.idle();

    expect(app.issues).toEqual([]);
    expect(app.texts()).toEqual(['"Customer 2"']);
    expect(app.core.getState().page.id).toBe('list');
  });

  it('reads the new record of the page after it closed its own dialog', async () => {
    const app = openCustomer(
      [
        { effect: 'set', path: 'app.id', value: 2 },
        { effect: 'closeDialog' },
        WAIT,
        show('$sources.customer.data.name'),
      ],
      { answers: { wait: [() => app.load()] } },
      { dialogs: { info: { uses: ['sources.customer'], body: [GO] } } },
    );
    void app.core.parts.dialogs.open('info', app.core.getState().page, { context: {} });

    app.dialog.send('go', 'click');
    await app.runtime.idle();

    expect(app.texts()).toEqual(['"Customer 2"']);
  });

  it.each<[string, (late: LateAnswer) => void]>([
    ['succeeds', (late) => late.give(1)],
    // The two customers have the same city.
    ['fails', (late) => late.refuse({ fields: { city: 'Wrong' } })],
  ])('says nothing about the new record when a save of the old one %s', async (_name, end) => {
    const late = lateAnswer();
    const saved: Json[] = [];
    const save = {
      effect: 'request',
      request: 'requests.save',
      args: { data: '{{ $event.data }}' },
      onError: [{ effect: 'formErrors', issues: '{{ $error.fields }}' }],
    };
    const app = openCustomer([{ effect: 'set', path: 'app.id', value: 2 }, save], {
      answers: { save: [late.answer] },
      parts: routesWith(() => ({ requestSucceeded: ({ key }) => saved.push(key) })),
    });

    app.page.send('go', 'click');
    await promisesDone();
    app.load();
    end(late);
    await app.runtime.idle();

    expect(app.calls[0].args).toMatchObject({ data: { name: 'Customer 1' } });
    expect(saved).toEqual([]);
    expect(app.page.messages('city')).toEqual([]);
    expect(app.runtime.getData()).toMatchObject({ name: 'Customer 2' });
  });

  it('can move the user after it showed another record on a page that it opened', async () => {
    const app = openCustomer(
      [
        { effect: 'navigate', page: 'pages.home' },
        WAIT,
        { effect: 'set', path: 'app.id', value: 2 },
        { effect: 'openDialog', dialog: 'dialogs.info' },
      ],
      {
        answers: { wait: [() => app.load()] },
        parts: routesWith((core) => ({
          navigate(id) {
            openPage(core, id);
            return Promise.resolve(true);
          },
        })),
      },
      { pages: { list: { path: '/list', body: [GO] } } },
    );
    openPage(app.core, 'list');

    app.page.send('go', 'click');
    await app.runtime.idle();

    expect(app.issues).toEqual([]);
    expect(app.core.getState().dialog?.id).toBe('info');
  });
});
