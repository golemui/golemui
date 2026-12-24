import { inspect } from 'node:util';
import { formHealth, widgetErrors } from '@golemui/core';
import { createWidgetErrorLogger } from '@golemui/core/internals';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { AppCatalog } from '../../catalog/app-catalog.js';
import type { AppHostEvent } from '../app-host-event.js';
import { createHandlers } from '../handlers/create-handlers.js';
import type { Surface } from '../surface/surface.js';
import { openPage } from '../testing/open-page.js';
import { refusal, runApp, type RunAppSetup, type TestApp } from '../testing/run-app.js';
import { CATALOG, type validator } from '../testing/spec-catalog.js';
import { button, input, type Json, repeater, text } from '../testing/widgets.js';

const catalog: AppCatalog = {
  ...CATALOG,
  password: { kind: 'input', events: ['load', 'change', 'blur'], props: {}, sensitive: true },
};
const SECRET = 'pw-4711';
const HIDDEN = '[redacted]';
const password = (path: string, more: Json = {}) => input(path, { type: 'password', ...more });
const go = (more: Json = {}) => button('go', { on: { click: 'handlers.go' }, ...more });

/** An app with a password and one handler, which starts with a click on "go". */
function openApp(steps: Json[], more: Json = {}, setup: RunAppSetup = {}): TestApp {
  const { body = [input('user'), password('password'), go()], ...rest } = more;
  const app = runApp(
    {
      formatVersion: 1,
      start: 'pages.login',
      pages: {
        login: { path: '/', body },
        welcome: { path: '/welcome/:name', body: [text('name', '{{ $route.params.name }}')] },
      },
      handlers: { go: steps },
      ...rest,
    },
    { ...setup, options: { catalog, ...setup.options } },
  );
  return app;
}

function typeLogin({ page }: TestApp): void {
  page.type('user', 'ada');
  page.type('password', SECRET);
}

async function clickGo(app: TestApp): Promise<void> {
  app.page.send('go', 'click');
  await app.runtime.idle();
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('a secret value in a running app', () => {
  it('goes to the request with its value', async () => {
    const app = openApp(
      [
        {
          effect: 'request',
          request: 'requests.login',
          args: { all: '{{ $event.data }}', one: '{{ $event.data.password }}' },
        },
      ],
      {},
      { answers: { login: [null] } },
    );
    typeLogin(app);

    await clickGo(app);

    expect(app.calls.map(({ args }) => args)).toEqual([
      { all: { user: 'ada', password: SECRET }, one: SECRET },
    ]);
  });

  it('goes to the request also from a page with a draft', async () => {
    const app = openApp(
      [{ effect: 'request', request: 'requests.save', args: { all: '{{ $event.data }}' } }],
      {
        pages: {
          login: {
            path: '/',
            uses: ['sources.user'],
            draft: { from: 'sources.user' },
            body: [input('user'), password('password'), go()],
          },
        },
        sources: { user: { request: 'requests.user' } },
      },
      {
        answers: { user: [{ user: 'ada' }], save: [null] },
        requests: { user: { readOnly: true } },
      },
    );
    await app.runtime.idle();
    app.page.type('password', SECRET);

    await clickGo(app);

    expect(app.calls.at(-1)?.args).toEqual({ all: { user: 'ada', password: SECRET } });
  });

  it('is in `getData()`, and not in an event for the host', () => {
    const app = openApp([], {
      body: [input('user', { on: { change: 'typed' } }), password('password')],
    });
    typeLogin(app);
    app.page.type('user', 'bob');

    expect(app.events.at(-1)?.data).toEqual({ user: 'bob', password: HIDDEN });
    expect(app.runtime.getData()).toEqual({ user: 'bob', password: SECRET });
  });

  it('leaves the detail of another input for a step', async () => {
    const body = [input('user', { on: { change: 'handlers.go' } }), password('password')];
    const app = openApp([{ effect: 'set', path: 'app.copy', value: '{{ $event.detail }}' }], {
      app: { copy: '' },
      body,
    });

    app.page.send('user', 'change', 'ada');
    await app.runtime.idle();

    expect(app.runtime.getAppValues()).toEqual({ copy: 'ada' });
  });

  it('is not in the detail of an event of its own input', () => {
    const events = { change: 'typed', blur: 'left' };
    const app = openApp([], {
      body: [input('user', { on: events }), password('pw', { on: events })],
    });

    app.page.send('user', 'blur', 'ada');
    app.page.send('pw', 'blur', SECRET);

    expect(app.events).toMatchObject([
      { name: 'left', detail: 'ada', widget: { path: 'user' } },
      { name: 'left', widget: { path: 'pw' } },
    ]);
    expect(app.events[1]).not.toHaveProperty('detail');
  });

  it('is not in the detail of a repeater around it or of an input for one part of it', () => {
    const on = { change: 'typed' };
    const app = openApp([], {
      body: [
        repeater(
          'cards',
          [password('cards.items.pin', { on }), input('cards.items.name', { on })],
          { on },
        ),
        password('range', { type: 'password' }),
        input('range.from', { on }),
      ],
    });

    app.page.send('cards', 'change', [{ pin: SECRET }]);
    app.page.send('range.from', 'change', SECRET);
    app.page.addRow('cards');
    app.page.send('cards.items.name[0]', 'change', 'Visa');
    app.page.send('cards.items.pin[0]', 'change', SECRET);

    const details = app.events.map(({ widget, detail }) => [widget?.path, detail]);
    expect(details).toContainEqual(['cards', undefined]);
    expect(details).toContainEqual(['range.from', undefined]);
    expect(details).toContainEqual(['cards.0.name', 'Visa']);
    expect(details).toContainEqual(['cards.0.pin', undefined]);
    expect(JSON.stringify(app.events)).not.toContain(SECRET);
  });

  it('is not in the detail of a row that also has an input at a fixed index', () => {
    const on = { change: 'typed' };
    const app = openApp([], {
      body: [
        password('cards.0.number', { on }),
        repeater('cards', [password('cards.items.pin', { on }), input('cards.items.name', { on })]),
      ],
    });
    app.page.addRow('cards');

    app.page.send('cards.items.pin[0]', 'change', SECRET);
    app.page.send('cards.items.name[0]', 'change', 'Visa');

    const details = app.events.map(({ widget, detail }) => [widget?.path, detail]);
    expect(details).toEqual([
      ['cards.0.pin', undefined],
      ['cards.0.name', 'Visa'],
    ]);
  });

  const READ = '{{ $event.data.password }}';
  const seenBy: [string, Json, (app: TestApp) => unknown][] = [
    ['set', { effect: 'set', path: 'app.copy', value: READ }, (app) => app.runtime.getAppValues()],
    ['toast', { effect: 'toast', level: 'info', text: READ }, (app) => app.toasts],
    ['emit', { effect: 'emit', name: 'sent', context: { value: READ } }, (app) => app.events],
    [
      'navigate',
      { effect: 'navigate', page: 'pages.welcome', params: { name: READ } },
      (app) => app.core.getState().route,
    ],
    [
      'openDialog',
      {
        effect: 'openDialog',
        dialog: 'dialogs.more',
        context: { copy: READ },
        data: { note: READ },
      },
      (app) => app.core.getState().dialog,
    ],
    [
      'formData',
      { effect: 'formData', path: 'user', value: READ },
      (app) => app.runtime.getData()['user'],
    ],
    [
      'formProp',
      { effect: 'formProp', uid: 'user', prop: 'autocomplete', value: READ },
      (app) => app.page.widget('user').props,
    ],
    [
      'formErrors',
      { effect: 'formErrors', issues: { user: READ } },
      (app) => app.page.messages('user'),
    ],
  ];

  it.each(seenBy)('is "[redacted]" for the step `%s`', async (_name, step, seen) => {
    const app = openApp([step], {
      app: { copy: '' },
      dialogs: { more: { body: [input('note')] } },
      start: 'pages.login',
    });
    typeLogin(app);

    await clickGo(app);

    const written = JSON.stringify(seen(app));
    expect(written).toContain(HIDDEN);
    expect(written).not.toContain(SECRET);
  });

  it('is "[redacted]" for `when`', async () => {
    const steps = [SECRET, HIDDEN].map((value) => ({
      effect: 'toast',
      level: 'info',
      text: `is ${value}`,
      when: `$event.data.password === "${value}"`,
    }));
    const app = openApp(steps);
    typeLogin(app);

    await clickGo(app);

    expect(app.toasts.map(({ text: shown }) => shown)).toEqual([`is ${HIDDEN}`]);
  });

  it('is "[redacted]" for each step of a handler that the submit starts', async () => {
    const app = openApp(
      [
        { effect: 'request', request: 'requests.login', args: { all: '{{ $event.data }}' } },
        { effect: 'set', path: 'app.copy', value: '{{ $event.data }}' },
        { effect: 'emit', name: 'sent' },
      ],
      {
        app: { copy: null },
        pages: {
          login: {
            path: '/',
            on: { submit: 'handlers.go' },
            body: [input('user'), password('password')],
          },
        },
      },
      { answers: { login: [null] } },
    );
    typeLogin(app);

    app.page.submit();
    await app.runtime.idle();

    expect(app.calls[0].args).toEqual({ all: { user: 'ada', password: SECRET } });
    expect(app.runtime.getAppValues()).toEqual({ copy: { user: 'ada', password: HIDDEN } });
    expect(app.events.map(({ data }) => data)).toEqual([{ user: 'ada', password: HIDDEN }]);
  });

  it('is "[redacted]" in the result of a dialog', async () => {
    const app = openApp(
      [
        { effect: 'openDialog', id: 'answer', dialog: 'dialogs.ask' },
        { effect: 'set', path: 'app.copy', value: '{{ $results.answer }}' },
      ],
      {
        app: { copy: null },
        dialogs: {
          ask: { body: [password('pin'), button('ok', { on: { click: 'handlers.ok' } })] },
        },
        handlers: {
          go: [
            { effect: 'openDialog', id: 'answer', dialog: 'dialogs.ask' },
            { effect: 'set', path: 'app.copy', value: '{{ $results.answer }}' },
          ],
          ok: [{ effect: 'closeDialog', result: '{{ $event.data }}' }],
        },
      },
    );
    app.page.send('go', 'click');
    await vi.waitFor(() => expect(app.dialog.view()).toBeDefined());
    app.dialog.type('pin', SECRET);

    app.dialog.send('ok', 'click');
    await app.runtime.idle();

    expect(app.runtime.getAppValues()).toEqual({ copy: { pin: HIDDEN } });
  });

  it('can still be shown by its page', () => {
    const app = openApp([], {
      body: [password('password'), text('shown', '{{ $form.password }}')],
    });

    app.page.type('password', SECRET);

    expect(app.page.widget('shown').props.value).toBe(SECRET);
  });

  it('is secret from the moment in which a step changes the autocomplete of its input', async () => {
    const app = openApp(
      [{ effect: 'formProp', uid: 'user', prop: 'autocomplete', value: 'cc-number' }],
      { body: [input('user', { on: { change: 'typed' } }), go()] },
    );
    app.page.type('user', 'ada');
    await clickGo(app);
    app.page.type('user', '4111');

    expect(app.events.map(({ data }) => data)).toEqual([{ user: 'ada' }, { user: HIDDEN }]);
  });

  it('is secret for the next steps of the run that changes the autocomplete', async () => {
    const app = openApp(
      [
        { effect: 'formProp', uid: 'number', prop: 'autocomplete', value: 'cc-number' },
        {
          effect: 'set',
          path: 'app.copy',
          value: { data: '{{ $event.data.number }}', detail: '{{ $event.detail }}' },
        },
        { effect: 'navigate', page: 'pages.welcome', params: { name: 'ada' } },
        { effect: 'emit', name: 'sent' },
        { effect: 'request', request: 'requests.save', args: { all: '{{ $event.data }}' } },
      ],
      { app: { copy: {} }, body: [input('number', { on: { change: 'handlers.go' } })] },
      { answers: { save: [null] } },
    );

    app.runtime.view.surfaces()[0].store.dispatch({
      type: 'SET_WIDGET_DATA',
      payload: { path: 'number', data: '4111' },
    });
    app.page.send('number', 'change', '4111');
    await app.runtime.idle();

    expect(app.runtime.getAppValues()).toEqual({ copy: { data: HIDDEN } });
    expect(app.events).toMatchObject([{ name: 'sent', data: { number: HIDDEN } }]);
    expect(app.calls[0].args).toEqual({ all: { number: '4111' } });
  });

  it.each(['a click', 'a submit'])(
    'stays hidden for the run of %s when its input is not secret any more',
    async (start) => {
      /** A page whose inputs change after the event. */
      const forgetSecrets = (surface: Surface): Surface =>
        Object.create(surface, {
          redacted: { value: vi.fn((data) => data).mockImplementationOnce(surface.redacted) },
        });
      const app = openApp(
        [
          { effect: 'set', path: 'app.isStarted', value: true },
          { effect: 'set', path: 'app.copy', value: '{{ $event.data.password }}' },
        ],
        { app: { isStarted: false, copy: '' } },
        {
          parts: {
            handlers: (core) => {
              const handlers = createHandlers(core);
              return {
                ...handlers,
                startFromEvent: (surface, id, event, cause) =>
                  start === 'a click'
                    ? handlers.startFromEvent(forgetSecrets(surface), id, event, cause)
                    : handlers.startFromSubmit(forgetSecrets(surface), id, cause),
              };
            },
          },
        },
      );
      typeLogin(app);

      await clickGo(app);

      expect(app.runtime.getAppValues()).toEqual({ isStarted: true, copy: HIDDEN });
    },
  );

  describe('that a step would write as the text "[redacted]"', () => {
    const CLEAN_NAMES =
      '{{ $event.data.users.map(user => ({ name: user.name.trim(), password: user.password })) }}';
    const TEXT =
      'The step wrote nothing, because its value has "[redacted]" in the place of a secret value. ' +
      'Only the args of a request can read a secret value.';
    const users = repeater('users', [input('users.items.name'), password('users.items.password')]);

    it.each<[string, Json, Json]>([
      ['its own input', { path: 'password', value: READ }, { path: 'user', value: 'bob' }],
      [
        'a list with secret inputs in its rows',
        { path: 'users', value: CLEAN_NAMES },
        { path: 'users', value: [{ name: 'Ada' }, { name: 'Bob', password: SECRET }] },
      ],
    ])('stays as it is in %s, and the step fails', async (_name, wrong, good) => {
      const app = openApp(
        [
          { effect: 'formData', ...good },
          { effect: 'formData', ...wrong },
        ],
        { body: [input('user'), password('password'), users, go()] },
      );
      typeLogin(app);
      app.page.addRow('users');
      app.page.addRow('users');
      app.page.type('users.items.password[1]', SECRET);

      await clickGo(app);

      expect(app.runtime.getData()).toMatchObject({
        password: SECRET,
        users: [{}, { password: SECRET }],
      });
      expect(app.issues).toMatchObject([
        {
          code: 'STEP_FAILED',
          path: '/handlers/go/1',
          message: `The step "formData" of the handler "go" failed. ${TEXT}`,
        },
      ]);
    });

    it.each([
      ['a secret input', '{{ $event.data }}'],
      ['a secret input in a row', { users: [{ name: 'Bob' }, { password: READ }] }],
    ])('opens no dialog with %s for it', async (_name, data) => {
      const app = openApp([{ effect: 'openDialog', dialog: 'dialogs.edit', data }], {
        dialogs: { edit: { body: [input('user'), password('password'), users] } },
      });
      typeLogin(app);

      await clickGo(app);

      expect(app.dialog.view()).toBeUndefined();
      expect(app.issues.map(({ message }) => message)).toEqual([
        `The step "openDialog" of the handler "go" failed. ${TEXT}`,
      ]);
    });

    it('opens a dialog for an empty one, and for a dialog that has no secret input', async () => {
      const app = openApp(
        [
          { effect: 'openDialog', dialog: 'dialogs.edit', data: '{{ $event.data }}' },
          { effect: 'openDialog', dialog: 'dialogs.name', data: '{{ $event.data }}' },
        ],
        {
          dialogs: {
            edit: { body: [input('user'), password('password')] },
            name: { body: [input('user')] },
          },
        },
      );
      app.page.type('user', 'ada');

      await clickGo(app);

      expect(app.issues).toEqual([]);
      expect(app.core.getState().dialog).toMatchObject({ id: 'name', data: { user: 'ada' } });
    });
  });

  it('shows the message of the server at its input, because the value is the sent one', async () => {
    const app = openApp(
      [
        {
          effect: 'request',
          request: 'requests.login',
          args: { password: READ },
          onError: [{ effect: 'formErrors', issues: '{{ $error.fields }}' }],
        },
      ],
      {},
      { answers: { login: [refusal({ fields: { password: 'Wrong password' } })] } },
    );
    typeLogin(app);

    await clickGo(app);

    expect(app.page.messages('password')).toEqual(['Wrong password']);
    expect(app.issues).toEqual([]);
  });
});

describe('a secret value in a page body', () => {
  it('goes to `onSubmit` and `getData()`, and not to an event', async () => {
    const events: AppHostEvent[] = [];
    const onSubmit = vi.fn();
    const { runtime, form } = openPage(
      [input('user', { on: { change: 'typed' } }), password('password', { on: { blur: 'left' } })],
      { catalog, onSubmit, onEvent: (event) => events.push(event) },
    );
    runtime.start();
    form.type('password', SECRET);
    form.type('user', 'ada');
    form.send('password', 'blur', SECRET);

    form.submit();
    await runtime.idle();

    expect(onSubmit.mock.calls).toEqual([[{ user: 'ada', password: SECRET }]]);
    expect(runtime.getData()).toEqual({ user: 'ada', password: SECRET });
    expect(events.map(({ name, data }) => [name, data])).toEqual([
      ['typed', { user: 'ada', password: HIDDEN }],
      ['left', { user: 'ada', password: HIDDEN }],
    ]);
    expect(events[1]).not.toHaveProperty('detail');
  });
});

describe('a typed value in the console and in the issues', () => {
  const TYPED = 'Confidential';

  /** Writes down each call of the console, with the causes and the errors inside a value. */
  function consoleText(): () => string {
    const written: unknown[] = [];
    for (const method of ['log', 'info', 'warn', 'error', 'debug'] as const) {
      vi.spyOn(console, method).mockImplementation((...values) => void written.push(...values));
    }
    return () => written.map((value) => inspect(value, { depth: null })).join('\n');
  }

  /** Each function of the document or of the host that gets the value and throws it again. */
  const functions = {
    fail: (value: unknown) => {
      if (value) {
        throw new Error(`Wrong value ${String(value)}`);
      }
      return '';
    },
  };
  const failingValidator: typeof validator = () => ({
    '~standard': {
      version: 1,
      vendor: 'spec',
      validate: (value) => {
        if (value === TYPED) {
          throw new Error(`Wrong value ${TYPED}`);
        }
        return { value };
      },
    },
  });
  const places: [string, string, Json, Partial<RunAppSetup['options']>?][] = [
    ['a prop', 'WIDGET_ERROR', { body: [text('x', '{{ $fn.fail($form.name) }}')] }],
    [
      'a text with more words',
      'WIDGET_ERROR',
      { body: [text('x', 'Hi {{ $fn.fail($form.name) }}')] },
    ],
    [
      'a condition',
      'WIDGET_ERROR',
      { body: [input('x', { readonly: { when: '$fn.fail($form.name)' } })] },
    ],
    ['a state', '', { body: [text('x', '1')], states: { wrong: '$fn.fail($form.name)' } }],
    [
      'a validator',
      'WIDGET_ERROR',
      { body: [input('x', { validator: { type: 'string' } })] },
      { validator: failingValidator },
    ],
    ['`$log`', '', { body: [text('x', '{{ $log($form.name) }}')] }],
    [
      'a step',
      'STEP_FAILED',
      { steps: [{ effect: 'toast', level: 'info', text: '{{ $fn.fail($event.data.name) }}' }] },
    ],
    [
      'the `when` of a step',
      'STEP_FAILED',
      {
        steps: [{ effect: 'toast', level: 'info', text: 'a', when: '$fn.fail($event.data.name)' }],
      },
    ],
    [
      '`$log` in a step',
      '',
      { steps: [{ effect: 'set', path: 'app.copy', value: '{{ $log($event.data.name) }}' }] },
    ],
    [
      'the title',
      'WIDGET_ERROR',
      {
        title: '{{ $fn.fail($app.copy) }}',
        steps: [{ effect: 'set', path: 'app.copy', value: '{{ $event.data.name }}' }],
      },
    ],
    [
      'the args of a source',
      'INVALID_REQUEST_ARGS',
      {
        uses: ['sources.list'],
        steps: [{ effect: 'set', path: 'app.copy', value: '{{ $event.data.name }}' }],
      },
    ],
  ];

  /** Writes what the form component of each framework writes to the console. */
  function writeAsComponent({ runtime }: TestApp): void {
    const [{ store }] = runtime.view.surfaces();
    widgetErrors(store.state$).subscribe(createWidgetErrorLogger(store));
    formHealth(store.state$).subscribe((health) => console.error(health));
  }

  function openPlace(
    { body = [], steps = [], uses, title, states }: Json,
    options: Partial<RunAppSetup['options']> = {},
  ): TestApp {
    const app = runApp(
      {
        formatVersion: 1,
        start: 'pages.home',
        app: { copy: '' },
        pages: {
          home: { path: '/', title, uses, states, body: [input('name'), ...body, go()] },
        },
        sources: {
          list: {
            request: 'requests.list',
            auto: true,
            args: { q: '{{ $fn.fail($app.copy) }}' },
          },
        },
        handlers: { go: steps },
      },
      {
        requests: { list: { readOnly: true, run: () => [] } },
        options: { catalog, functions, ...options },
      },
    );
    writeAsComponent(app);
    return app;
  }

  it.each(places)('is not there after %s got it', async (_name, code, setup, options) => {
    const written = consoleText();
    const app = openPlace(setup, options);
    await app.runtime.idle();
    app.page.type('name', TYPED);
    if (options?.validator !== undefined) {
      app.page.type('x', TYPED);
    }

    await clickGo(app);

    // First the fault itself, because a page with no fault says nothing about its texts.
    expect(app.issues.map((issue) => issue.code)).toEqual(code === '' ? [] : [code]);
    const { issues, widgetErrors, health } = app;
    expect(JSON.stringify([issues, widgetErrors, health])).not.toContain(TYPED);
    expect(written()).not.toContain(TYPED);
  });

  // A state whose expression throws is not active, and core says nothing about it.
  it.each(places.filter(([name]) => name !== 'a state'))(
    'is there for a developer after %s, with `devTools: true`',
    async (_name, _code, setup, options) => {
      const written = consoleText();
      const app = openPlace(setup, { ...options, devTools: true });
      await app.runtime.idle();
      app.page.type('name', TYPED);
      if (options?.validator !== undefined) {
        app.page.type('x', TYPED);
      }

      await clickGo(app);

      expect(written()).toContain(TYPED);
      expect(JSON.stringify([app.issues, app.widgetErrors, app.health])).not.toContain(TYPED);
    },
  );
});
