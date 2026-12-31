import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AppDocumentError } from './app-document-error.js';
import { createPageRuntime } from './create-page-runtime.js';
import { LOAD_AGAIN_DELAY } from './runtime-limits.js';
import { openPage } from './testing/open-page.js';
import { CATALOG, validator } from './testing/spec-catalog.js';
import { fakeTranslator } from './testing/fake-translator.js';
import { button, input, type Json, repeater, text } from './testing/widgets.js';

/** An expression that the validator accepts and that throws for each value of `name`. */
const BROKEN = '{{ $form.name.length.map(part => part) }}';

describe('createPageRuntime', () => {
  beforeEach(() => {
    // The form and the runtime write the cause of an error to the console.
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('shows a page, sends an event and submits its data', async () => {
    const onEvent = vi.fn();
    const onSubmit = vi.fn();
    const { runtime, form } = openPage(
      [
        input('email', { label: 'Email' }),
        text('greeting', '{{ "Hello " + $form.email }}'),
        button('help', { on: { click: 'helpOpened' } }),
        button('send', { actionType: 'submit' }),
      ],
      { hostEvents: { helpOpened: { events: ['click'] } }, onEvent, onSubmit },
    );
    runtime.start();

    form.type('email', 'ada@example.com');
    form.send('help', 'click', { item: 'a' });
    form.submit();
    await runtime.idle();

    expect(form.view()).toMatchObject({
      id: 'signup',
      kind: 'page',
      key: 'signup',
      health: { status: 'ok' },
      focusHeading: false,
    });
    expect(form.view()).not.toHaveProperty('title');
    expect(form.widget('greeting').props.value).toBe('Hello ada@example.com');
    expect(onEvent.mock.calls).toEqual([
      [
        {
          name: 'helpOpened',
          data: { email: 'ada@example.com' },
          detail: { item: 'a' },
          widget: { uid: 'help', type: 'button' },
        },
      ],
    ]);
    expect(onSubmit.mock.calls).toEqual([[{ email: 'ada@example.com' }]]);
  });

  it('gives an event of a row with the name of the document and the row', () => {
    const onEvent = vi.fn();
    const { runtime, form } = openPage(
      [repeater('lines', [input('lines.items.price', { on: { change: 'priceChanged' } })])],
      { data: { lines: [{ price: '1' }, { price: '2' }] }, onEvent },
    );
    runtime.start();

    form.type('lines.items.price[1]', '3');

    expect(onEvent.mock.calls).toEqual([
      [
        {
          name: 'priceChanged',
          data: { lines: [{ price: '1' }, { price: '3' }] },
          widget: { uid: 'lines.items.price', type: 'textinput', path: 'lines.1.price' },
          row: { index: 1, indexes: [1], path: 'lines.1' },
        },
      ],
    ]);
  });

  it('gives the host its own copy of the detail of an event', () => {
    const picked = { row: { id: 1 }, index: 0 };
    const { runtime, form } = openPage([button('open', { on: { click: 'opened' } })], {
      onEvent: ({ detail }) => {
        (detail as Json).row.id = 2;
      },
    });
    runtime.start();

    form.send('open', 'click', picked);

    expect(picked).toEqual({ row: { id: 1 }, index: 0 });
  });

  it('throws every issue of a wrong page body', () => {
    const body = [input('name', { props: { rows: 3 } }), input('city', { type: 'textinptu' })];

    const create = () => createPageRuntime(body, { catalog: CATALOG, name: 'signup' });

    expect(create).toThrow(AppDocumentError);
    expect(create).toThrow(/^The page body has 2 errors\. The first one: /);
    try {
      create();
    } catch (error) {
      const { issues } = error as AppDocumentError;
      expect(issues.map(({ code, path }) => [code, path])).toEqual([
        ['UNKNOWN_KEY', '/body/0/props/rows'],
        ['UNKNOWN_WIDGET_TYPE', '/body/1/type'],
      ]);
    }
  });

  // An older browser can refuse a regular expression that the server accepted.
  it('starts with a rule that is no regular expression, and gives the host a warning', () => {
    const onIssue = vi.fn();
    const { runtime, form } = openPage(
      [input('code', { validator: { type: 'string', pattern: '[a-' } }), input('name')],
      { validator, validators: { string: { regularExpressions: ['pattern'] } }, onIssue },
    );
    runtime.start();

    expect(form.view().health).toEqual({ status: 'ok' });
    expect(onIssue.mock.calls).toEqual([
      [
        {
          code: 'INVALID_VALUE',
          severity: 'warning',
          message: expect.stringMatching(/^Invalid rule "pattern" on widget "code": /),
          path: '/body/0/validator/pattern',
        },
      ],
    ]);
  });

  it('says that a list of issues with more than 100 faults is not complete', () => {
    const wrong = (count: number) =>
      Array.from({ length: count }, (_, index) => button(`b${index}`, { type: 'unknown' }));
    const errorOf = (count: number): AppDocumentError => {
      try {
        openPage(wrong(count));
      } catch (error) {
        return error as AppDocumentError;
      }
      throw new Error('The page body was accepted.');
    };

    expect(errorOf(3).message).toMatch(/^The page body has 3 errors\. The first one: /);
    expect(errorOf(500).message).toMatch(
      /^The page body has at least 100 errors\. The first one: /,
    );
    expect(errorOf(500).issues).toHaveLength(101);
  });

  it('throws for a JSON text, because the host parses it', () => {
    const create = (body: unknown) => () =>
      createPageRuntime(body, { catalog: CATALOG, name: 'signup' });

    expect(create('[]')).toThrow(AppDocumentError);
    expect(create('[]')).toThrow(/^The page body has an error: .* \(at \/body\)$/);
    expect(create([])).not.toThrow();
  });

  it('works with a copy of the page body, of the data and of the states', () => {
    const body = [
      input('name', { label: 'Name', 'label.short': 'Short name' }),
      text('sum', '{{ $form.sizes.length }}'),
    ];
    const data = { name: 'Ada', sizes: [1] };
    const states = { short: '$form.name.length < 4' };
    const { runtime, form } = openPage(body, { data, states });

    body[0].label = 'Changed';
    states.short = 'true';
    data.name = 'Linus';
    data.sizes.push(2);
    form.type('name', 'Ada L');

    expect(form.widget('name').label).toBe('Name');
    expect(form.widget('sum').props.value).toBe(1);
    expect(runtime.getData()).toEqual({ name: 'Ada L', sizes: [1] });
  });

  it('reads the states of the options', () => {
    const { form } = openPage([input('name', { label: 'Name', 'label.short': 'N' })], {
      states: { short: '$form.name === "a"' },
    });

    form.type('name', 'a');

    expect(form.widget('name').label).toBe('N');
  });

  it('names the rule and the option for a rule with no validator', () => {
    const body = [
      input('a'),
      repeater('lines', [
        {
          kind: 'layout',
          type: 'stack',
          children: [input('lines.items.b', { 'validator.short': { type: 'string' } })],
        },
      ]),
    ];
    const options = { states: { short: 'true' } };

    expect(() => openPage(body, options)).toThrow(
      new TypeError(
        'The page body has a validation rule at ' +
          '/body/1/props/template/children/0/children/0/validator.short, and the option "validator" ' +
          'is missing. For the rules of GolemUI, write `validator: initValidators()` with the import ' +
          'from "@golemui/gui-validators".',
      ),
    );
    expect(() => openPage(body, { ...options, validator })).not.toThrow();
  });

  it('leaves out a key of `data` that is undefined, so the first value of the document counts', () => {
    const { runtime } = openPage([input('name', { defaultValue: 'Ada' }), input('city')], {
      data: { name: undefined, city: null },
    });

    expect(runtime.getData()).toEqual({ name: 'Ada', city: null });
  });

  it.each([
    ['a list', ['a']],
    ['a map', new Map()],
    ['a class', new Date()],
  ])('throws for %s as the values of the host', (_name, values) => {
    const options = { catalog: CATALOG, name: 'signup' };
    expect(() => createPageRuntime([], { ...options, values: values as Json })).toThrow(
      /"values" must be an object/,
    );
    const { runtime } = openPage([input('name')]);
    expect(() => runtime.setValues(values as Json)).toThrow(/setValues needs an object/);
  });

  it('names itself for a wrong option of the validator', () => {
    const options = { catalog: CATALOG, name: 'signup', allowedWidgets: 'text' as Json };

    expect(() => createPageRuntime([], options)).toThrow(
      'Invalid option "allowedWidgets" of createPageRuntime.',
    );
  });

  it('names each value of `data` that is no JSON', () => {
    const data = { born: new Date(0), size: Number.NaN, list: [() => 1], big: 1n };

    expect(() => openPage([input('name')], { data })).toThrow(
      new TypeError(
        '"data" must be JSON, and these values are not:\n' +
          '- /born: an object of the class "Date", write an ISO text such as "2026-12-23"\n' +
          '- /size: the number NaN\n' +
          '- /list/0: a function\n' +
          '- /big: a bigint',
      ),
    );
    expect(() => openPage([input('name')], { data: [] as Json })).toThrow(
      new TypeError('"data" must be an object, and it is an array of 0 items.'),
    );
  });

  it('names no place for a list of widgets that is no list', () => {
    const create = () => openPage('x' as Json);

    expect(create).toThrow(AppDocumentError);
    expect(create).toThrow(/\(at \/body\)$/);
    const error = new AppDocumentError('The page body', [
      { code: 'WRONG_TYPE', severity: 'error', message: 'Wrong.', path: '' } as Json,
    ]);
    expect([error.name, error.message]).toEqual([
      'AppDocumentError',
      'The page body has an error: Wrong.',
    ]);
  });

  it('gives a name to each widget with no `uid`', () => {
    const onEvent = vi.fn();
    const send = { kind: 'action', type: 'button', label: 'Send', on: { click: 'sent' } };
    const { runtime, form } = openPage([input('name', { on: { blur: 'left' } }), send], {
      hostEvents: { sent: { events: ['click'] }, left: { events: ['blur'] } },
      onEvent,
    });
    runtime.start();

    form.send('button_1', 'click');
    form.send('name', 'blur');

    expect(onEvent.mock.calls).toStrictEqual([
      [{ name: 'sent', data: { name: null }, widget: { uid: 'button_1', type: 'button' } }],
      [
        {
          name: 'left',
          data: { name: null },
          widget: { uid: 'name', type: 'textinput', path: 'name' },
        },
      ],
    ]);
  });

  it('gives the data before `start()`, and two runtimes with one body share nothing', () => {
    const body = [input('name')];
    const first = openPage(body, { data: { name: 'Ada' } });
    const second = openPage(body, { data: { name: 'Linus' } });

    first.form.type('name', 'Ada L');

    expect(first.runtime.getData()).toEqual({ name: 'Ada L' });
    expect(second.runtime.getData()).toEqual({ name: 'Linus' });
  });

  it('gives each form a name, so two forms with one body have no equal id', () => {
    const body = [input('email')];

    const names = ['login', 'signup'].map(
      (name) => openPage(body, { name }).form.view().store.getState().formName,
    );

    expect(names).toEqual(['login', 'signup']);
  });

  it('computes the page one time at the creation', () => {
    const count = vi.fn((value: unknown) => value);

    openPage([text('shown', '{{ $fn.count($meta.limit) }}'), input('name')], {
      functions: { count },
      values: { limit: 3 },
      data: { name: 'Ada' },
    });

    expect(count.mock.calls).toEqual([[3]]);
  });

  describe('setValues', () => {
    it('replaces all values that the page reads as `$meta`, also before `start()`', () => {
      const { runtime, form } = openPage([text('shown', '{{ $meta }}')], {
        values: { user: 'Ada', role: 'admin' },
      });

      runtime.setValues({ user: 'Linus' });

      expect(form.widget('shown').props.value).toEqual({ user: 'Linus' });
      expect(() => runtime.setValues(null as Json)).toThrow(
        new TypeError('setValues needs an object, and it got null.'),
      );
    });
  });

  describe('setError', () => {
    it('shows the error view, sends no submit and keeps the text', async () => {
      const onSubmit = vi.fn();
      const onHealth = vi.fn();
      const { runtime, form } = openPage([input('name'), text('shown', '{{ $form.name }}')], {
        onSubmit,
        onHealth,
      });
      runtime.start();

      runtime.setError({ message: 'The server does not answer.', code: 1200 });
      form.type('name', 'Ada');
      form.submit();
      runtime.view.handleFormSubmit(form.view().key);
      await runtime.idle();

      const health = { status: 'errored', message: 'The server does not answer.', code: 1200 };
      expect(form.view().health).toEqual(health);
      expect(onSubmit).not.toHaveBeenCalled();

      runtime.setError(null);
      form.submit();
      await runtime.idle();

      expect(form.widget('shown').props.value).toBe('Ada');
      expect(onSubmit.mock.calls).toEqual([[{ name: 'Ada' }]]);
      expect(onHealth.mock.calls).toEqual([[{ status: 'ok' }], [health], [{ status: 'ok' }]]);
    });

    it('gives a message with no code, and keeps the error of a widget for later', () => {
      const { runtime, form } = openPage([input('name')]);
      vi.useFakeTimers();
      form.failToLoad();
      vi.runAllTimers();
      form.failToLoad();

      runtime.setError({ message: 'First' });
      runtime.setError({ message: 'Second' });

      expect(form.view().health).toEqual({ status: 'errored', message: 'Second' });
      runtime.setError(null);
      runtime.setError(null);
      expect(form.view().health).toMatchObject({ code: 30 });
    });

    it.each([
      [
        { message: 'x', code: 999 },
        '"code" of setError must be a whole number from 1000, because the smaller codes belong to ' +
          'the package, and it is the number 999.',
      ],
      [
        { message: 'x', code: 1000.5 },
        '"code" of setError must be a whole number from 1000, because the smaller codes belong to ' +
          'the package, and it is the number 1000.5.',
      ],
      [
        [],
        'setError needs null or an object with a text "message", and it got an array of 0 items.',
      ],
      [undefined, 'setError needs null or an object with a text "message", and it got nothing.'],
    ])('throws for %j', (error, message) => {
      const { runtime } = openPage([input('name')]);

      expect(() => runtime.setError(error as Json)).toThrow(new TypeError(message));
    });
  });

  describe('onSubmit', () => {
    it('gets no call for a form with a wrong value', async () => {
      const onSubmit = vi.fn();
      const { runtime, form } = openPage(
        [input('name', { validator: { type: 'string', required: true } })],
        { validator, onSubmit },
      );
      runtime.start();

      form.submit();
      // A component could call it with no check.
      runtime.view.handleFormSubmit(form.view().key);
      await runtime.idle();

      expect(onSubmit).not.toHaveBeenCalled();
      expect(form.messages('name')).toEqual(['Required']);
    });

    it('gets no second call while the first one runs', async () => {
      const answers: (() => void)[] = [];
      const onSubmit = vi.fn(() => new Promise<void>((resolve) => answers.push(resolve)));
      const { runtime, form } = openPage([input('name')], { onSubmit });
      runtime.start();

      form.submit();
      form.submit();
      expect(onSubmit).toHaveBeenCalledTimes(1);
      answers[0]();
      await runtime.idle();
      form.submit();

      expect(onSubmit).toHaveBeenCalledTimes(2);
    });

    it('shows the messages of a rejection at the inputs until the user changes the value', async () => {
      const onIssue = vi.fn();
      const onSubmit = vi.fn(() => Promise.reject({ fields: { email: 'Email is taken' } }));
      const { runtime, form } = openPage([input('email'), input('name')], { onSubmit, onIssue });
      runtime.start();

      form.type('email', 'a');
      form.submit();
      await runtime.idle();
      expect(form.messages('email')).toEqual(['Email is taken']);

      form.type('name', 'Ada');
      expect(form.messages('email')).toEqual(['Email is taken']);
      form.type('email', 'b');
      expect(form.messages('email')).toEqual([]);
      expect(onIssue).not.toHaveBeenCalled();
    });

    it('sends the form again after a message of the server at another input', async () => {
      const onSubmit = vi
        .fn()
        .mockRejectedValueOnce({ fields: { start: 'Start is after end' } })
        .mockResolvedValueOnce(undefined);
      const { runtime, form } = openPage([input('start'), input('end')], { onSubmit });
      runtime.start();

      form.submit();
      await runtime.idle();
      form.type('end', '5');
      form.submit();
      await runtime.idle();

      expect(onSubmit).toHaveBeenCalledTimes(2);
      expect(form.messages('start')).toEqual([]);
    });

    it('gives an issue for a message with no input that the user can correct', async () => {
      const onIssue = vi.fn();
      const fields = {
        adress: 'wrong path',
        hidden: 'hidden',
        disabled: 'disabled',
        readonly: 'read-only',
        changed: 'changed',
        name: 'Too short',
      };
      const { promise, reject } = laterPromise();
      const { runtime, form } = openPage(
        [
          input('hidden', { exclude: { when: 'true' } }),
          input('disabled', { disabled: true }),
          input('readonly', { readonly: { when: 'true' } }),
          input('changed'),
          input('name'),
        ],
        { onSubmit: () => promise, onIssue },
      );
      runtime.start();

      form.submit();
      form.type('changed', 'typed during the request');
      reject({ fields });
      await runtime.idle();

      expect(form.messages('name')).toEqual(['Too short']);
      expect(form.messages('changed')).toEqual([]);
      expect(form.messages('disabled')).toEqual([]);
      const issues = onIssue.mock.calls.map(([issue]) => issue);
      expect(issues.map(({ code, severity }) => [code, severity])).toEqual(
        Array.from({ length: 5 }, () => ['INPUT_NOT_FOUND', 'warning']),
      );
      expect(issues.map(({ message }) => /path "(\w+)"/.exec(message)?.[1])).toEqual([
        'adress',
        'hidden',
        'disabled',
        'readonly',
        'changed',
      ]);
      expect(JSON.stringify(issues)).not.toContain('typed during');
    });

    it.each([
      ['a rejection', () => Promise.reject({ message: 'Secret text of the server' })],
      ['a rejection with no reason', () => Promise.reject()],
      ['a rejection with empty fields', () => Promise.reject({ fields: {} })],
      [
        'a function that throws',
        () => {
          throw new Error('Secret text of the server');
        },
      ],
    ])('gives one issue for %s and keeps the form', async (_name, onSubmit) => {
      const logged = vi.spyOn(console, 'error').mockImplementation(() => undefined);
      const onIssue = vi.fn();
      const { runtime, form } = openPage([input('name')], { onSubmit, onIssue });
      runtime.start();
      form.type('name', 'Ada');

      form.submit();
      await runtime.idle();

      expect(onIssue.mock.calls).toEqual([
        [{ code: 'REQUEST_FAILED', severity: 'error', message: expect.any(String) }],
      ]);
      expect(JSON.stringify(onIssue.mock.calls)).not.toContain('Secret');
      // The issue does not name the cause, so a developer finds it in the console.
      expect(logged).toHaveBeenCalledTimes(1);
      expect(form.view().health).toEqual({ status: 'ok' });
      expect(runtime.getData()).toEqual({ name: 'Ada' });
    });

    it('compares a message with the sent values, also when the host changes its copy', async () => {
      const onSubmit = (data: Json) => {
        data.name = 'changed by the host';
        return Promise.reject({ fields: { name: 'Taken' } });
      };
      const { runtime, form } = openPage([input('name')], { onSubmit });
      runtime.start();

      form.type('name', 'Ada');
      form.submit();
      await runtime.idle();

      expect(form.messages('name')).toEqual(['Taken']);
    });
  });

  describe('a rejection of onSubmit', () => {
    async function rejectWith(reason: unknown) {
      const issues: Json[] = [];
      const opened = openPage([input('email'), input('name')], {
        onSubmit: () => Promise.reject(reason),
        onIssue: (issue) => issues.push(issue),
      });
      opened.runtime.start();
      opened.form.submit();
      await opened.runtime.idle();
      return { ...opened, issues };
    }

    it('shows each text of a list', async () => {
      const { form, issues } = await rejectWith({
        fields: { email: 'Taken', name: ['Too short', 'No digits'] },
      });

      expect(form.messages('email')).toEqual(['Taken']);
      expect(form.messages('name')).toEqual(['Too short', 'No digits']);
      expect(issues).toEqual([]);
    });

    it.each([
      ['an empty text', ''],
      ['a number', 7],
      ['an empty list', []],
      ['a wrong list', ['a', 1]],
    ])(
      'gives a warning with the path for %s, and shows the other messages',
      async (_name, wrong) => {
        const { form, issues } = await rejectWith({ fields: { email: 'Taken', name: wrong } });

        expect(form.messages('email')).toEqual(['Taken']);
        expect(form.messages('name')).toEqual([]);
        expect(issues).toEqual([
          {
            code: 'REQUEST_FAILED',
            severity: 'warning',
            message: expect.stringContaining('the input "name"'),
          },
        ]);
      },
    );

    it.each([undefined, null])('reads the value %s as no message for the input', async (value) => {
      const { form, issues } = await rejectWith({ fields: { email: 'Taken', name: value } });

      expect(form.messages('email')).toEqual(['Taken']);
      expect(form.messages('name')).toEqual([]);
      expect(issues).toEqual([]);
    });

    it('is a failed request when no value of `fields` is a text', async () => {
      const { form, issues } = await rejectWith({ fields: { email: '', name: ' ' } });

      expect(form.messages('email')).toEqual([]);
      expect(issues.map(({ code, severity }) => [code, severity])).toEqual([
        ['REQUEST_FAILED', 'error'],
      ]);
    });

    it('gives the host the reason in words and in the console, and not in the issue', async () => {
      const cause = new Error('Confidential');

      const { issues } = await rejectWith(cause);

      expect(issues).toEqual([
        {
          code: 'REQUEST_FAILED',
          severity: 'error',
          message:
            'The function "onSubmit" threw or rejected with no message for an input. The form keeps ' +
            'its values. The cause is in the console. Show the fault to the user, for example with ' +
            'setError.',
        },
      ]);
      expect(vi.mocked(console.error).mock.calls).toEqual([[cause]]);
    });

    it('is a failed request when `fields` throws, and the form works again', async () => {
      const { form, issues, runtime } = await rejectWith({
        get fields() {
          throw new Error('wrong');
        },
      });

      expect(issues.map(({ code }) => code)).toEqual(['REQUEST_FAILED']);
      form.submit();
      await runtime.idle();
      expect(issues).toHaveLength(2);
    });
  });

  describe('the life of the runtime', () => {
    it('starts again for a `stop()` and a `start()` inside a callback', () => {
      const { translator, setLanguage, listenerCount } = fakeTranslator('en');
      const { runtime, form } = openPage(
        [button('a', { on: { click: 'clicked' } }), input('name', { label: { key: 'name' } })],
        {
          localization: translator,
          hostEvents: { clicked: { events: ['click'] } },
          onEvent() {
            runtime.stop();
            runtime.start();
          },
        },
      );
      runtime.start();

      form.send('a', 'click');

      expect(listenerCount()).toBe(1);
      setLanguage('es');
      expect(form.widget('name').label).toBe('name in es');
    });

    it('gives an issue for a listener that throws, and calls the other ones', () => {
      const issues: Json[] = [];
      const { runtime, form } = openPage([input('name')], {
        onIssue: (issue) => issues.push(issue),
      });
      runtime.start();
      const other = vi.fn();
      runtime.view.subscribe(() => {
        throw new Error('Confidential');
      });
      runtime.view.subscribe(other);

      runtime.setError({ message: 'Wait' });

      expect(other).toHaveBeenCalledTimes(1);
      expect(issues).toEqual([
        {
          code: 'CALLBACK_FAILED',
          severity: 'error',
          message:
            'A listener of the host threw. The runtime went on. The cause is in the console.',
        },
      ]);
      form.type('name', 'Ada');
      expect(runtime.getData()).toEqual({ name: 'Ada' });
    });

    it('calls no listener that another listener ended during the same change', () => {
      const { runtime } = openPage([input('name')]);
      const last = vi.fn();
      let endLast: () => void = () => undefined;
      runtime.view.subscribe(() => endLast());
      endLast = runtime.view.subscribe(last);

      runtime.setError({ message: 'Wait' });

      expect(last).not.toHaveBeenCalled();
    });

    it('subscribes to the translator one time for two calls of `start()`', () => {
      const { translator, listenerCount } = fakeTranslator('en');
      const { runtime } = openPage([input('name')], { localization: translator });

      runtime.start();
      runtime.start();

      expect(listenerCount()).toBe(1);
      runtime.dispose();
      expect(listenerCount()).toBe(0);
    });

    it('reports nothing that a callback causes after it disposed the runtime', () => {
      const onIssue = vi.fn(() => runtime.dispose());
      const wrong = { wrong: 1 };
      const { runtime } = openPage([input('name')], { onIssue });
      runtime.updateData(wrong);
      runtime.updateData(wrong);

      runtime.start();

      expect(onIssue).toHaveBeenCalledTimes(1);
      runtime.updateData(wrong);
      expect(onIssue).toHaveBeenCalledTimes(1);
    });

    it('shows the texts that the translator loaded later for the same language', () => {
      const { translator, setLanguage } = fakeTranslator('en');
      const translate = vi.spyOn(translator, 'translate');
      const { runtime, form } = openPage([input('name', { label: { key: 'name' } })], {
        localization: translator,
      });
      runtime.start();
      const listener = vi.fn();
      runtime.view.subscribe(listener);

      translate.mockReturnValue('Full name');
      setLanguage('en');

      expect(form.widget('name').label).toBe('Full name');
      expect(listener).toHaveBeenCalledTimes(1);
    });

    it('starts and ends when the code of the translator throws', () => {
      const issues: Json[] = [];
      const wrong = () => {
        throw new Error('Confidential');
      };
      const subscribe = vi.fn().mockImplementationOnce(wrong).mockReturnValue(wrong);
      const { runtime } = openPage([input('name')], {
        localization: { ...fakeTranslator('en').translator, subscribe },
        onIssue: (issue) => issues.push(issue),
      });

      runtime.start();
      runtime.stop();
      runtime.start();
      runtime.stop();
      runtime.start();
      runtime.dispose();

      expect(subscribe).toHaveBeenCalledTimes(3);
      expect(issues.map(({ code }) => code)).toEqual(['CALLBACK_FAILED', 'CALLBACK_FAILED']);
      expect(issues[0].message).toMatch(/^The translator of the host threw/);
      expect(JSON.stringify(issues)).not.toContain('Confidential');
      expect(() => runtime.start()).toThrow(/disposed/);
    });

    it('gives an issue for an `async` callback that fails, and none for `onIssue`', async () => {
      const onIssue = vi.fn(async () => {
        throw new Error('also wrong');
      });
      const { runtime, form } = openPage([button('a', { on: { click: 'clicked' } })], {
        hostEvents: { clicked: { events: ['click'] } },
        onEvent: async () => {
          throw new Error('Confidential');
        },
        onIssue,
      });
      runtime.start();

      form.send('a', 'click');
      await vi.waitFor(() => expect(onIssue).toHaveBeenCalled());
      await Promise.resolve();

      expect(onIssue.mock.calls).toEqual([
        [
          {
            code: 'CALLBACK_FAILED',
            severity: 'error',
            message:
              'A callback of the host threw. The runtime went on. The cause is in the console.',
          },
        ],
      ]);
      expect(JSON.stringify(onIssue.mock.calls)).not.toContain('Confidential');
      expect(console.error).toHaveBeenCalledTimes(2);
    });

    it('sends the event `load` that came before the first `start()`', () => {
      const onEvent = vi.fn();
      const { runtime, form } = openPage([button('help', { on: { load: 'loaded' } })], {
        hostEvents: { loaded: { events: ['load'] } },
        onEvent,
      });

      form.send('help', 'load');
      expect(onEvent).not.toHaveBeenCalled();
      runtime.start();

      expect(onEvent.mock.calls.map(([{ name }]) => name)).toEqual(['loaded']);
      runtime.stop();
      runtime.start();
      expect(onEvent).toHaveBeenCalledTimes(1);
    });

    it('copies the detail of an event at the moment of the event', () => {
      const details: unknown[] = [];
      const row = { id: 1 };
      const click = { on: { click: 'clicked' } };
      const { runtime, form } = openPage([button('a', click), button('b', click)], {
        hostEvents: { clicked: { events: ['click'] } },
        onEvent({ detail, widget }) {
          details.push(detail);
          if (widget?.uid === 'a') {
            form.send('b', 'click', { row });
            row.id = 2;
          }
        },
      });
      runtime.start();

      form.send('a', 'click');

      expect(details).toEqual([undefined, { row: { id: 1 } }]);
    });

    it('writes each value of a callback that calls the runtime many times', () => {
      const lines = Array.from({ length: 1_200 }, () => ({ a: '' }));
      const onIssue = vi.fn();
      const { runtime, form } = openPage(
        [button('a', { on: { click: 'clicked' } }), repeater('lines', [input('lines.items.a')])],
        {
          data: { lines: lines.slice(0, 3) },
          hostEvents: { clicked: { events: ['click'] } },
          onEvent: () =>
            lines.forEach((_line, index) =>
              runtime.updateData({ [`lines.${index % 3}.a`]: String(index) }),
            ),
          onIssue,
        },
      );
      runtime.start();

      form.send('a', 'click');

      expect(runtime.getData()).toEqual({ lines: [{ a: '1197' }, { a: '1198' }, { a: '1199' }] });
      expect(onIssue).not.toHaveBeenCalled();
    });

    it('calls no callback of the host before `start()`, and then the ones that waited', () => {
      const calls: string[] = [];
      const { runtime, form } = openPage(
        [
          input('name', { on: { change: 'nameChanged' } }),
          text('broken', BROKEN),
          button('send', { actionType: 'submit' }),
        ],
        {
          data: { name: 'Ada' },
          onEvent: () => calls.push('event'),
          onSubmit: () => calls.push('submit'),
          onIssue: ({ code }) => calls.push(code),
          onHealth: ({ status }) => calls.push(status),
          onWidgetErrors: ({ length }) => calls.push(`${length} errors`),
        },
      );
      form.type('name', 'Linus');
      form.submit();

      expect(calls).toEqual([]);
      runtime.start();
      expect(calls).toEqual(['event', 'WIDGET_ERROR', 'ok', '1 errors']);
    });

    it('keeps at most 100 issues for the first `start()`', () => {
      const onIssue = vi.fn();
      const { runtime } = openPage([input('name')], { onIssue });

      for (let count = 0; count < 150; count += 1) {
        runtime.updateData({ [`wrong${count}`]: 1 });
      }
      runtime.start();

      expect(onIssue).toHaveBeenCalledTimes(100);
      expect(onIssue.mock.calls[0][0].message).toContain('"wrong0"');
    });

    it('follows the language of the translator between `start()` and `stop()`', () => {
      const { translator, setLanguage, listenerCount } = fakeTranslator('en');
      const { runtime, form } = openPage([input('name', { label: { key: 'name' } })], {
        localization: translator,
      });
      const listener = vi.fn();
      runtime.view.subscribe(listener);
      expect(listenerCount()).toBe(0);

      runtime.start();
      setLanguage('es');
      expect(form.widget('name').label).toBe('name in es');
      expect(form.view().store.getState().lang).toBe('es');
      expect(listener).toHaveBeenCalledTimes(1);

      runtime.stop();
      expect(listenerCount()).toBe(0);
      setLanguage('fr');
      expect(form.widget('name').label).toBe('name in es');
      runtime.start();
      expect(form.widget('name').label).toBe('name in fr');
      expect(listenerCount()).toBe(1);
      expect(runtime.view.localization).toBe(translator);
    });

    it('keeps the page and the text after `stop()` and `start()`', () => {
      const { runtime, form } = openPage([input('name')]);
      const { store, key } = form.view();
      runtime.start();
      form.type('name', 'Ada');

      runtime.stop();
      runtime.stop();
      runtime.start();
      runtime.start();

      expect(form.view()).toMatchObject({ store, key });
      expect(runtime.getData()).toEqual({ name: 'Ada' });
    });

    it('does nothing after `dispose()`, and `start()` throws', async () => {
      const host = {
        onEvent: vi.fn(),
        onHealth: vi.fn(),
        onIssue: vi.fn(),
        onWidgetErrors: vi.fn(),
        onSubmit: vi.fn(() => new Promise(() => undefined)),
      };
      const listener = vi.fn();
      const { runtime, form } = openPage([input('name', { on: { change: 'changed' } })], host);
      runtime.view.subscribe(listener);
      runtime.start();
      form.submit();
      const idle = runtime.idle();
      vi.clearAllMocks();

      runtime.dispose();
      runtime.dispose();
      await idle;
      await runtime.idle();
      form.type('name', 'Ada');
      form.submit();
      runtime.setError({ message: 'x', code: 1 });
      runtime.setValues(null as Json);
      runtime.updateData({ name: undefined as Json, wrong: 1 });
      runtime.stop();

      for (const callback of [...Object.values(host), listener]) {
        expect(callback).not.toHaveBeenCalled();
      }
      expect(form.view().health).toEqual({ status: 'ok' });
      expect(() => runtime.start()).toThrow(
        new Error(
          'This runtime was disposed, and start() cannot follow dispose(). The usual cause is a ' +
            'cleanup of a component that calls dispose(): React in strict mode runs each cleanup ' +
            'one time and then starts the component again. Call stop() in the cleanup.',
        ),
      );
    });

    it('sends no first submit after `dispose()`', async () => {
      const onSubmit = vi.fn();
      const { runtime, form } = openPage([input('name')], { onSubmit });
      runtime.start();

      runtime.dispose();
      form.submit();
      await runtime.idle();

      expect(onSubmit).not.toHaveBeenCalled();
    });

    it('drops the answer of a submit that comes after `dispose()`', async () => {
      const onIssue = vi.fn();
      const { promise, reject } = laterPromise();
      const { runtime, form } = openPage([input('name')], { onSubmit: () => promise, onIssue });
      runtime.start();
      form.submit();

      runtime.dispose();
      reject({ fields: { name: 'Taken' } });
      await promise.catch(() => undefined);
      await Promise.resolve();

      expect(onIssue).not.toHaveBeenCalled();
      expect(form.messages('name')).toEqual([]);
    });
  });

  describe('the view', () => {
    it('gives the same list of surfaces until something in it changes', () => {
      const { runtime, form } = openPage([input('name')]);
      const listener = vi.fn();
      const end = runtime.view.subscribe(listener);
      const before = runtime.view.surfaces();

      form.type('name', 'Ada');
      expect(runtime.view.surfaces()).toBe(before);
      expect(listener).not.toHaveBeenCalled();

      runtime.setError({ message: 'Wrong' });
      expect(runtime.view.surfaces()).not.toBe(before);
      expect(listener).toHaveBeenCalledTimes(1);

      end();
      runtime.setError(null);
      expect(listener).toHaveBeenCalledTimes(1);
    });

    it('has nothing of an app', () => {
      const { view } = openPage([input('name')]).runtime;

      expect(view.documentTitle()).toBeUndefined();
      expect(view.messages()).toEqual([]);
      expect(view.leaveQuestion()).toBeNull();
      expect(view.openAddress('/customers')).toBe(false);
      expect(view.answerLeave('leave')).toBeUndefined();
      expect(view.closeDialog()).toBeUndefined();
      expect(view.messagesTaken([])).toBeUndefined();
    });

    it('drops a call with a key that is not on the screen any more', async () => {
      const onSubmit = vi.fn();
      const { runtime } = openPage([input('name')], { onSubmit });
      runtime.start();

      runtime.view.handleFormSubmit('other');
      await runtime.idle();

      expect(onSubmit).not.toHaveBeenCalled();
    });

    it('sends the event `load` of a widget one time for each widget and row', () => {
      const onEvent = vi.fn();
      const load = { on: { load: 'loaded' } };
      const { runtime, form } = openPage(
        [button('help', load), repeater('lines', [input('lines.items.a', load)])],
        { data: { lines: [{}, {}] }, hostEvents: { loaded: { events: ['load'] } }, onEvent },
      );
      runtime.start();

      for (const uid of ['help', 'lines.items.a[0]', 'lines.items.a[1]', 'help']) {
        form.send(uid, 'load');
      }

      expect(onEvent.mock.calls.map(([{ widget, row }]) => [widget.uid, row?.index])).toEqual([
        ['help', undefined],
        ['lines.items.a', 0],
        ['lines.items.a', 1],
      ]);
    });
  });

  it('draws the form one more time after a widget whose code did not load', async () => {
    vi.useFakeTimers();
    const onHealth = vi.fn();
    const { runtime, form } = openPage([input('name')], { onHealth });
    runtime.start();
    const { store, key } = form.view();
    const listener = vi.fn();
    runtime.view.subscribe(listener);

    form.failToLoad();
    // The form stays on the screen until the other widgets had time to fail too.
    expect(form.view()).toMatchObject({ key, health: { status: 'ok' } });
    expect(listener).not.toHaveBeenCalled();
    const idle = vi.fn();
    void runtime.idle().then(idle);
    await vi.advanceTimersByTimeAsync(LOAD_AGAIN_DELAY - 1);
    expect(idle).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(idle).toHaveBeenCalled();
    expect(listener).toHaveBeenCalledTimes(1);
    const second = form.view();
    expect(second).toMatchObject({ health: { status: 'ok' } });
    expect(second.store).toBe(store);
    expect(second.key).not.toBe(key);

    form.failToLoad();
    const third = form.view();
    expect(third).toMatchObject({ key: second.key, health: { status: 'errored', code: 30 } });
    form.failToLoad();
    expect(form.view().key).toBe(second.key);
    expect(onHealth.mock.calls.map(([{ code }]) => code)).toEqual([undefined, 30]);
  });

  it('gives a page the health `errored` for a fault in its first computation', () => {
    // One state that needs more steps than one evaluation can have.
    const rows = Array.from({ length: 1_100 }, (_, index) => index);
    const pair =
      '$meta.rows.filter(first => $meta.rows.filter(second => first < second).length < 0)';

    const { form, runtime } = openPage([input('name')], {
      states: { broken: `${pair}.length > 0` },
      values: { rows },
      limits: { steps: 10_000_000 },
    });

    expect(form.view().health).toMatchObject({ status: 'errored', code: 50 });
    expect(() => runtime.start()).not.toThrow();
  });

  describe('devTools', () => {
    function connections(options: Json) {
      const connect = vi.fn(() => ({ init: vi.fn(), send: vi.fn() }));
      vi.stubGlobal('window', { __REDUX_DEVTOOLS_EXTENSION__: { connect } });
      const { form } = openPage([input('name')], options);
      form.type('name', 'Ada');
      return connect;
    }

    it('connects the store of the page with its name', () => {
      const connect = connections({ devTools: true });

      expect(connect.mock.calls).toEqual([[{ name: 'signup' }]]);
      expect(connect.mock.results[0].value.send).toHaveBeenCalled();
    });

    it.each([{}, { devTools: false }])('connects nothing with %j', (options) => {
      expect(connections(options)).not.toHaveBeenCalled();
    });

    it('works in a process with no window', () => {
      expect(() => openPage([input('name')], { devTools: true })).not.toThrow();
    });
  });
});

function laterPromise() {
  let reject: (reason: unknown) => void = () => undefined;
  const promise = new Promise<void>((_resolve, refuse) => {
    reject = refuse;
  });
  return { promise, reject };
}
