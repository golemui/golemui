import { describe, expect, it } from 'vitest';
import type { AppDocument } from '../format/app-document';
import type { AppPatchOperation } from '../operations/app-operation';
import { applyOperations } from '../operations/apply-operations';
import type { AppRequest } from '../runtime/app-request';
import {
  lateAnswer,
  refusal,
  runApp,
  type RunAppSetup,
  type TestApp,
} from '../runtime/testing/run-app';
import { CATALOG } from '../runtime/testing/spec-catalog';
import { validateAppDocument } from '../validate/validate-app-document';
import { describeAppFormat } from './describe-format';
import { WIDGET_SET } from './describe-format.spec.utils';

/** A part of a document that a spec writes freely. */
type Json = any;
/** One value of a document that breaks a rule, and one of a document that does not. */
type Broken<Value> = { broken: Value; correct: Value };

const MARK = '- NO CHECK: ';
const READ_ONLY = { readOnly: true };

/** Each rule with the mark in the text, with a host that has each mark of a request. */
const RULES = describeAppFormat({
  catalog: WIDGET_SET,
  requests: { a: { userGesture: true, result: {} } },
})
  .split('\n')
  .filter((line) => line.startsWith(MARK))
  .map((line) => line.slice(MARK.length));

/** Gives the one rule of the text that starts with these words, with the mark or without it. */
function ruleWith(start: string): string {
  const rules = describeAppFormat({ catalog: WIDGET_SET })
    .split('\n')
    .filter((line) => line.replace(MARK, '- ').startsWith(`- ${start}`));
  expect(rules).toHaveLength(1);
  return rules[0];
}

/** The starts of the rules that no app can show, with the reason. */
const RULES_WITH_NO_APP: readonly (readonly [start: string, reason: string])[] = [
  [
    'For a password, a code or the number of a card,',
    'The input works. The value then stands as normal text in what the app gives to its host.',
  ],
  ['Show at most 200 rows in one widget.', 'It is about the time that the browser needs.'],
];
/** The starts of the rules that a spec of this file shows. */
const shownRules: string[] = [];

/** Makes the spec of one rule. Its name is the start of the rule. */
function itShows(start: string, show: () => void | Promise<void>): void {
  shownRules.push(start);
  it(start, show);
}

const settle = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 5));
const input = (path: string, more: Json = {}): Json => {
  return { kind: 'input', type: 'textinput', path, ...more };
};
const button = (uid: string, click: string): Json => {
  return { kind: 'action', type: 'button', uid, label: uid, on: { click } };
};
const submitButton = { kind: 'action', type: 'button', uid: 'send', actionType: 'submit' };
const text = (uid: string, value: Json, more: Json = {}): Json => {
  return { kind: 'display', type: 'text', uid, props: { value }, ...more };
};
const app = (pages: Json, more: Json = {}): Json => {
  return { formatVersion: 1, start: 'pages.home', ...more, pages };
};

/** Starts an app after the validator has accepted its document, so no check has found the fault. */
function start(document: Json, setup: RunAppSetup = {}): TestApp {
  expect(validateAppDocument(document, { catalog: CATALOG }).issues).toEqual([]);
  return runApp(document, setup);
}
/** Gives the args of each call of one request. */
function argsOf({ calls }: TestApp, request: string): Json[] {
  return calls.filter((call) => call.request === request).map(({ args }) => args);
}
const codesOf = ({ issues }: TestApp): string[] => issues.map(({ code }) => code);

describe('the rules with the mark NO CHECK', () => {
  it('have each one a spec of this file, or a reason why no app can show it', () => {
    const starts = [...shownRules, ...RULES_WITH_NO_APP.map(([ruleStart]) => ruleStart)];
    const rulesOf = (ruleStart: string) => RULES.filter((rule) => rule.startsWith(ruleStart));

    expect(starts.filter((ruleStart) => rulesOf(ruleStart).length !== 1)).toEqual([]);
    expect(RULES.filter((rule) => !starts.some((ruleStart) => rule.startsWith(ruleStart)))) //
      .toEqual([]);
    expect(RULES.length).toBe(starts.length);
  });
});

describe('a page and its inputs', () => {
  itShows('Before you send a list, check that each page', () => {
    const document = app(
      { home: { path: '/', body: [] } },
      {
        sources: { orders: { request: 'requests.list', auto: true } },
        handlers: { save: [{ effect: 'validate' }] },
      },
    );
    const { calls, page } = start(document, {
      answers: { list: [[]] },
      requests: { list: READ_ONLY },
    });

    // The page is empty, the source loads nothing, and nothing runs the handler.
    expect(page.uids().filter((uid) => !uid.startsWith('#'))).toEqual([]);
    expect(calls).toEqual([]);
  });

  itShows('A page that edits a record needs a `draft`', async () => {
    const save = async (page: Json): Promise<Json> => {
      const body = [input('state'), input('note'), submitButton];
      const document = app(
        {
          home: {
            path: '/',
            uses: ['sources.order'],
            on: { submit: 'handlers.save' },
            body,
            ...page,
          },
        },
        {
          sources: { order: { request: 'requests.get', auto: true } },
          handlers: {
            save: [
              { effect: 'request', request: 'requests.save', args: { order: '{{ $event.data }}' } },
            ],
          },
        },
      );
      const running = start(document, {
        answers: { get: [{ state: 'open', note: 'Call first' }], save: [{}] },
        requests: { get: READ_ONLY },
      });
      await settle();
      running.page.type('state', 'sent');
      running.page.submit();
      await settle();
      return argsOf(running, 'save')[0].order;
    };

    expect(await save({})).toEqual({ state: 'sent', note: null });
    expect(await save({ draft: { from: 'sources.order' } })).toEqual({
      state: 'sent',
      note: 'Call first',
    });
  });

  itShows('`"on": { "submit": "handlers.save" }` of a page', async () => {
    /** Gives the number of the requests after one click. The browser then sends a submit too. */
    const callsAfterClick = async (on: Json, name: string): Promise<number> => {
      const required = { validator: { type: 'string', required: true }, defaultValue: name };
      const button = { ...submitButton, ...on };
      const body = [input('name', required), button];
      const document = app(
        { home: { path: '/', on: { submit: 'handlers.save' }, body } },
        { handlers: { save: [{ effect: 'request', request: 'requests.save' }] } },
      );
      const running = start(document, { answers: { save: [{}, {}] } });
      running.page.send('send', 'click');
      await settle();
      running.page.submit();
      await settle();
      return running.calls.length;
    };
    const click = { on: { click: 'handlers.save' } };

    expect(await callsAfterClick({}, 'Ada')).toBe(1);
    expect(await callsAfterClick({}, '')).toBe(0);
    expect(await callsAfterClick(click, 'Ada')).toBe(2);
    expect(await callsAfterClick(click, '')).toBe(1);
  });

  itShows('A page that creates a record has no `draft`.', () => {
    const document = app({
      home: {
        path: '/',
        data: { 'address.city': 'Rome', address: { street: 'Main' }, nothing: 'x' },
        body: [input('address.city'), input('address.street')],
      },
    });
    const { page } = start(document);
    const { data } = page.view().store.getState() as Json;

    expect(data.address.street).toBe('Main');
    expect(data.address.city).toBeUndefined();
  });

  itShows('`$event.detail` is what the widget sent.', async () => {
    const steps = [
      { effect: 'set', path: 'app.detail', value: "{{ $event.detail ?? 'nothing' }}" },
      { effect: 'set', path: 'app.data', value: '{{ $event.data.name }}' },
    ];
    const document = app(
      { home: { path: '/', body: [input('name', { on: { change: 'handlers.pick' } })] } },
      { app: { detail: '', data: '' }, handlers: { pick: steps } },
    );
    const { page, runtime } = start(document);
    page.type('name', 'Ada');
    await settle();

    expect(runtime.getAppValues()).toEqual({ detail: 'nothing', data: 'Ada' });
  });

  itShows('A hidden input is not checked,', async () => {
    const events = async (isShown: boolean): Promise<Json[]> => {
      const required = { validator: { type: 'string', required: true, minLength: 5 } };
      const include = { when: '$form.kind === "company"' };
      const body = [input('kind'), input('vat', { ...required, include }), submitButton];
      const data = { kind: isShown ? 'company' : 'person', vat: 'B-1' };
      const document = app(
        { home: { path: '/', data, on: { submit: 'handlers.save' }, body } },
        {
          handlers: {
            save: [{ effect: 'emit', name: 'saved', context: { data: '{{ $event.data }}' } }],
          },
        },
      );
      const running = start(document);
      running.page.submit();
      await settle();
      return running.events.map(({ payload }) => (payload as Json).data);
    };

    expect(await events(true)).toEqual([]);
    expect(await events(false)).toEqual([{ kind: 'person' }]);
  });

  itShows('Only the args of a step `request` get the value of a secret input.', async () => {
    const secret = input('code', { props: { autocomplete: 'one-time-code' } });
    const code = '{{ $event.data.code }}';
    const steps = [
      { effect: 'set', path: 'app.code', value: code },
      { effect: 'request', request: 'requests.check', args: { code } },
    ];
    const document = app(
      { home: { path: '/', body: [secret, button('check', 'handlers.check')] } },
      { app: { code: '' }, handlers: { check: steps } },
    );
    const running = start(document, { answers: { check: [{}] } });
    running.page.type('code', '123456');
    running.page.send('check', 'click');
    await settle();

    expect(running.runtime.getAppValues()).toEqual({ code: '[redacted]' });
    expect(argsOf(running, 'check')).toEqual([{ code: '123456' }]);
    expect(running.issues).toEqual([]);
  });

  itShows('In a handler, the value of an input of a row', async () => {
    const row = {
      kind: 'layout',
      type: 'stack',
      uid: 'row',
      children: [input('lines.items.amount', { on: { change: 'handlers.pick' } })],
    };
    const rows = [
      { id: 1, amount: 'one' },
      { id: 2, amount: 'two' },
    ];
    const body = [
      {
        kind: 'input',
        type: 'repeater',
        path: 'lines',
        defaultValue: rows,
        props: { template: row },
      },
    ];
    const paths: Broken<string> = {
      broken: "{{ $event.data.lines.items.amount ?? 'nothing' }}",
      correct: '{{ $event.data.lines[$event.row.index].amount }}',
    };
    const steps = Object.entries(paths).map(([key, value]) => {
      return { effect: 'set', path: `app.${key}`, value };
    });
    const document = app(
      { home: { path: '/', body } },
      { app: { broken: '', correct: '' }, handlers: { pick: steps } },
    );
    const { page, runtime } = start(document);
    await settle();
    page.type('lines.items.amount[1]', 'second');
    await settle();

    expect(runtime.getAppValues()).toEqual({ broken: 'nothing', correct: 'second' });
  });
});

describe('an expression', () => {
  itShows('`when` and a state are active only when the result is exactly `true`.', () => {
    const conditions: Broken<string> = { broken: '$form.name', correct: '!!$form.name' };
    const texts = Object.entries(conditions).map(([uid, when]) =>
      text(uid, 'x', { include: { when } }),
    );
    const states = { broken: '$form.name', correct: '!!$form.name' };
    const inState = Object.keys(states).map((name) => {
      return text(`${name}State`, 'x', { include: { in: [name] } });
    });
    const body = [input('name'), ...texts, ...inState];
    const { page } = start(app({ home: { path: '/', states, body } }));
    page.type('name', 'Ada');
    const names = ['broken', 'brokenState', 'correct', 'correctState'];

    expect(names.filter((name) => page.widget(name) !== undefined)).toEqual([
      'correct',
      'correctState',
    ]);
  });

  itShows('In `$form`, an input with no value is `undefined`,', async () => {
    const body = [
      input('name', { on: { change: 'handlers.pick' } }),
      text('broken', '{{ $form.name === null }}'),
      text('correct', '{{ !$form.name }}'),
    ];
    const pick = [{ effect: 'set', path: 'app.name', value: '{{ $event.data.name }}' }];
    const document = app({ home: { path: '/', body } }, { app: { name: '' }, handlers: { pick } });
    const { page, runtime } = start(document);
    const shown = () => ['broken', 'correct'].map((uid) => page.widget(uid).props.value);

    expect(shown()).toEqual([false, true]);
    page.type('name', 'Ada');
    expect(shown()).toEqual([false, false]);
    page.type('name', '');
    expect(shown()).toEqual([false, true]);
    await settle();
    expect(runtime.getAppValues()).toEqual({ name: null });
  });
});

describe('a source', () => {
  itShows('A source loads by itself only with `"auto": true`', async () => {
    const loadsWith = async (source: Json, more: Json = {}): Promise<number> => {
      const document = app(
        {
          home: {
            path: '/',
            uses: ['sources.list'],
            body: [input('name'), button('load', 'handlers.load'), button('open', 'handlers.open')],
            ...more,
          },
          other: { path: '/other', body: [button('back', 'handlers.back')] },
        },
        {
          app: { status: 'open' },
          sources: { list: { request: 'requests.list', ...source } },
          handlers: {
            load: [{ effect: 'reload', source: 'sources.list' }],
            open: [{ effect: 'navigate', page: 'pages.other' }],
            back: [{ effect: 'navigate', page: 'pages.home' }],
          },
        },
      );
      const running = start(document, {
        answers: { list: [{ name: 'a' }, { name: 'b' }, { name: 'c' }] },
        requests: { list: READ_ONLY },
      });
      await settle();
      const firstCount = running.calls.length;
      running.page.send('open', 'click');
      await settle();
      running.page.send('back', 'click');
      await settle();
      // The page opens again with the data that the source has.
      expect(running.calls).toHaveLength(firstCount);
      running.page.send('load', 'click');
      await settle();
      expect(running.calls).toHaveLength(firstCount + 1);
      return firstCount;
    };

    expect(await loadsWith({})).toBe(0);
    expect(await loadsWith({ auto: true })).toBe(1);
    expect(await loadsWith({}, { draft: { from: 'sources.list' } })).toBe(1);
  });

  itShows('Write an optional arg as `{{ $app.status ?? undefined }}`.', async () => {
    const argsWith = async (status: string, first: Json): Promise<Json> => {
      const source = { request: 'requests.list', auto: true, args: { status } };
      const document = app(
        { home: { path: '/', uses: ['sources.list'], body: [] } },
        { app: { status: first }, sources: { list: source } },
      );
      const running = start(document, { answers: { list: [[]] }, requests: { list: READ_ONLY } });
      await settle();
      return argsOf(running, 'list')[0];
    };

    expect(await argsWith('{{ $app.status }}', null)).toEqual({ status: null });
    expect(await argsWith('{{ $app.status ?? undefined }}', null)).toEqual({});
    expect(await argsWith('{{ $app.status ?? undefined }}', '')).toEqual({ status: '' });
    expect(await argsWith('{{ $app.status || undefined }}', '')).toEqual({});
  });

  itShows('The `pick` of a source for a `draft` needs the key of each input.', async () => {
    const savedWith = async (pick: string[]): Promise<Json> => {
      const save = {
        effect: 'request',
        request: 'requests.save',
        args: { order: '{{ $event.data }}' },
      };
      const document = app(
        {
          home: {
            path: '/',
            uses: ['sources.order'],
            draft: { from: 'sources.order' },
            on: { submit: 'handlers.save' },
            body: [input('state'), input('note'), submitButton],
          },
        },
        {
          sources: { order: { request: 'requests.get', pick } },
          handlers: { save: [save] },
        },
      );
      const running = start(document, {
        answers: { get: [{ state: 'open', note: 'Call first' }], save: [{}] },
        requests: { get: READ_ONLY },
      });
      await settle();
      running.page.submit();
      await settle();
      return argsOf(running, 'save')[0].order;
    };

    expect(await savedWith(['state'])).toEqual({ state: 'open', note: null });
    expect(await savedWith(['state', 'note'])).toEqual({ state: 'open', note: 'Call first' });
  });

  itShows('In `$sources.<id>.data` and in `$results.<id>`, name only a key', () => {
    const row = { type: 'object', properties: { name: { type: 'string' } } };
    const requests = { list: { ...READ_ONLY, result: { type: 'array', items: row } } };
    const codesWith = (expression: string, more: Json = {}): string[] => {
      const body = [
        text('value', `{{ ${expression} }}`),
        input(more.draft === undefined ? 'name' : 'nmae'),
        {
          kind: 'display',
          type: 'table',
          uid: 'table',
          props: { rows: '{{ $sources.list.data }}', columns: [{ key: 'nmae' }] },
          on: { click: 'handlers.open' },
        },
      ];
      const document = app(
        { home: { path: '/', uses: ['sources.list'], body, ...more } },
        {
          sources: { list: { request: 'requests.list', auto: true } },
          handlers: {
            open: [{ effect: 'toast', level: 'info', text: '{{ $event.detail.row.nmae }}' }],
          },
        },
      );
      return validateAppDocument(document, { catalog: CATALOG, requests }).issues.map(
        ({ code }) => code,
      );
    };

    expect(codesWith('$sources.list.data[0].nmae')).toEqual(['UNKNOWN_ANSWER_KEY']);
    // The column of the table and the row of the event have the wrong key too, with no issue.
    expect(codesWith('$sources.list.data[0].name')).toEqual([]);
    expect(codesWith('$sources.list.data[0].name', { draft: { from: 'sources.list' } })).toEqual(
      [],
    );
    expect(codesWith('$sources.list.data.map((row) => row.nmae)')).toEqual([]);
    expect(codesWith('($sources.list.data ?? [])[0].nmae')).toEqual([]);
  });
});

describe('a value with a date and a time', () => {
  itShows('An input with the mark `local time` has a value with no time zone', async () => {
    const moment = '2027-03-01T08:30:00.000Z';
    const two = (part: number): string => String(part).padStart(2, '0');
    const date = new Date(moment);
    const localTime = `2027-03-0${date.getDate()}T${two(date.getHours())}:${two(date.getMinutes())}:00`;
    const body = [
      { kind: 'input', type: 'dateTimePicker', path: 'at', on: { change: 'handlers.pick' } },
      text('form', '{{ $form.at }}'),
      text('answer', '{{ $sources.meeting.data.at }}'),
    ];
    const document = app(
      {
        home: {
          path: '/',
          uses: ['sources.meeting'],
          draft: { from: 'sources.meeting' },
          body,
        },
      },
      {
        app: { at: '' },
        sources: { meeting: { request: 'requests.get' } },
        handlers: { pick: [{ effect: 'set', path: 'app.at', value: '{{ $event.data.at }}' }] },
      },
    );
    const { page, runtime } = start(document, {
      answers: { get: [{ at: moment }] },
      requests: { get: READ_ONLY },
    });
    await settle();
    page.send('at', 'change');
    await settle();

    expect(page.widget('form').props.value).toBe(localTime);
    expect(page.widget('answer').props.value).toBe(moment);
    expect(runtime.getAppValues()).toEqual({ at: moment });
  });
});

describe('a handler', () => {
  itShows('`$event.data` is the data of the form,', async () => {
    const steps = [
      { effect: 'set', path: 'app.broken', value: '{{ $event.data }}' },
      { effect: 'set', path: 'app.correct', value: '{{ $event.data.status }}' },
    ];
    const body = [input('status', { on: { change: 'handlers.pick' } }), input('note')];
    const { page, runtime } = start(
      app(
        { home: { path: '/', body } },
        { app: { broken: null, correct: null }, handlers: { pick: steps } },
      ),
    );
    page.type('status', 'sent');
    await settle();

    expect(runtime.getAppValues()).toEqual({
      broken: { status: 'sent', note: null },
      correct: 'sent',
    });

    // On a page with a `draft`, it also has the keys of the record that have no input.
    const record = { id: 7, status: 'open', note: '', number: 'N-1' };
    const withDraft = start(
      app(
        {
          home: {
            path: '/',
            uses: ['sources.order'],
            draft: { from: 'sources.order' },
            body,
          },
        },
        {
          app: { broken: null, correct: null },
          sources: { order: { request: 'requests.get' } },
          handlers: { pick: steps },
        },
      ),
      { answers: { get: [record] }, requests: { get: READ_ONLY } },
    );
    await settle();
    withDraft.page.type('status', 'sent');
    await settle();
    expect(withDraft.runtime.getAppValues()['broken']).toEqual({
      ...record,
      status: 'sent',
      note: null,
    });
  });

  itShows('Give an `id` to each row that you write into a list.', async () => {
    /** Gives the prop that the handler wrote into each row, after the rows got a new order. */
    const propsAfter = async (rows: Json[]): Promise<Json> => {
      const template = {
        kind: 'layout',
        type: 'stack',
        uid: 'row',
        children: [input('lines.items.note', { uid: 'note' }), button('find', 'handlers.find')],
      };
      const steps = [
        { effect: 'request', request: 'requests.find' },
        { effect: 'formProp', uid: 'note', prop: 'autocomplete', value: 'found' },
      ];
      const body = [{ kind: 'input', type: 'repeater', path: 'lines', props: { template } }];
      const page = { path: '/', uses: ['sources.order'], draft: { from: 'sources.order' }, body };
      const document = app(
        { home: page },
        { sources: { order: { request: 'requests.get' } }, handlers: { find: steps } },
      );
      const answer = lateAnswer();
      const running = start(document, {
        answers: { get: [{ lines: rows }, { lines: [...rows].reverse() }], find: [answer.answer] },
        requests: { get: READ_ONLY },
      });
      await settle();
      running.page.send('find[1]', 'click');
      running.runtime.refresh(['get']);
      await settle();
      answer.give({});
      await settle();
      return [0, 1].map((index) => running.page.widget(`note[${index}]`).props?.autocomplete);
    };

    expect(
      await propsAfter([
        { id: 1, note: 'a' },
        { id: 2, note: 'b' },
      ]),
    ).toEqual(['found', undefined]);
    expect(await propsAfter([{ note: 'a' }, { note: 'b' }])).toEqual([undefined, undefined]);
  });

  /** Sends one event to a widget whose handler starts a request that changes data. */
  const callsAfter = async (event: string, request: Partial<AppRequest>): Promise<string> => {
    const widgets: { [event: string]: Json } = {
      click: button('a', 'handlers.save'),
      change: input('a', { on: { change: 'handlers.save' } }),
      blur: input('a', { on: { blur: 'handlers.save' } }),
      filter: input('a', { type: 'dropdown', on: { filter: 'handlers.save' } }),
      submit: submitButton,
    };
    const on = event === 'submit' ? { on: { submit: 'handlers.save' } } : {};
    const running = start(
      app(
        { home: { path: '/', ...on, body: [widgets[event]] } },
        { handlers: { save: [{ effect: 'request', request: 'requests.save' }] } },
      ),
      { answers: { save: [{}] }, requests: { save: request } },
    );
    if (event === 'submit') {
      running.page.submit();
    } else if (event === 'change') {
      running.page.type('a', 'x');
    } else {
      running.page.send('a', event, event === 'filter' ? 'x' : undefined);
    }
    await settle();
    return running.calls.length === 1 ? 'runs' : codesOf(running).join();
  };

  itShows(
    'A request that changes data starts only from `click`, `submit` or `change`.',
    async () => {
      expect(await callsAfter('click', {})).toBe('runs');
      expect(await callsAfter('submit', {})).toBe('runs');
      expect(await callsAfter('change', {})).toBe('runs');
      expect(await callsAfter('blur', {})).toBe('REQUEST_NOT_ALLOWED');
      expect(await callsAfter('filter', {})).toBe('REQUEST_NOT_ALLOWED');
      expect(await callsAfter('blur', READ_ONLY)).toBe('runs');
    },
  );

  itShows('A request with the mark `Only after a click or a submit`', async () => {
    const request = { userGesture: true };

    expect(await callsAfter('click', request)).toBe('runs');
    expect(await callsAfter('submit', request)).toBe('runs');
    expect(await callsAfter('change', request)).toBe('REQUEST_NOT_ALLOWED');
  });

  /** An app with a list on the page `home`, and a button on the page `edit` that runs `steps`. */
  const listAfter = async (source: Json, steps: Json[]): Promise<Json> => {
    const running = start(
      app(
        {
          home: {
            path: '/',
            uses: ['sources.list'],
            body: [
              text('count', '{{ $sources.list.data }}'),
              button('load', 'handlers.load'),
              button('open', 'handlers.open'),
            ],
          },
          edit: { path: '/edit', body: [button('save', 'handlers.save')] },
        },
        {
          sources: { list: { request: 'requests.list', ...source } },
          handlers: {
            load: [{ effect: 'reload', source: 'sources.list' }],
            open: [{ effect: 'navigate', page: 'pages.edit' }],
            save: [...steps, { effect: 'navigate', page: 'pages.home' }],
          },
        },
      ),
      {
        answers: { list: ['old', 'new', 'newer'], save: [{}] },
        requests: { list: READ_ONLY },
      },
    );
    await settle();
    if (source.auto !== true) {
      running.page.send('load', 'click');
      await settle();
    }
    running.page.send('open', 'click');
    await settle();
    running.page.send('save', 'click');
    await settle();
    return running.page.widget('count').props.value;
  };
  const save = { effect: 'request', request: 'requests.save' };
  const reload = { effect: 'reload', source: 'sources.list' };

  itShows('After a request that changes data, a source keeps its old data', async () => {
    expect(await listAfter({ auto: true }, [save])).toBe('old');
    expect(await listAfter({ auto: true }, [save, reload])).toBe('new');

    /** Says if the app asks about text that is not saved after the save of a record. */
    const asksAfter = async (steps: Json[]): Promise<boolean> => {
      const args = { order: '{{ $event.data }}' };
      const navigate = { effect: 'navigate', page: 'pages.list' };
      const document = app(
        {
          home: {
            path: '/',
            uses: ['sources.list'],
            draft: { from: 'sources.list' },
            on: { submit: 'handlers.save' },
            body: [input('name'), submitButton],
          },
          list: { path: '/list', body: [] },
        },
        {
          sources: { list: { request: 'requests.get' } },
          handlers: { save: [{ ...save, args }, ...steps, navigate] },
        },
      );
      const running = start(document, {
        answers: { get: [{ name: 'Ada' }, { name: 'Bea' }], save: [{}] },
        requests: { get: READ_ONLY },
      });
      await settle();
      running.page.type('name', 'Bea');
      running.page.submit();
      await settle();
      return running.runtime.view.leaveQuestion() !== null;
    };
    expect(await asksAfter([])).toBe(true);
    expect(await asksAfter([reload])).toBe(false);
  });

  itShows('`reload` works for a source of the open page', async () => {
    expect(await listAfter({ auto: true }, [reload])).toBe('new');
    expect(await listAfter({}, [reload])).toBe('old');
  });

  it('waits for the data of a `reload`, but not for a source of another page', async () => {
    const waitsWith = async (uses: string[]): Promise<boolean> => {
      const steps = [reload, { effect: 'toast', level: 'info', text: 'next' }];
      const document = app(
        {
          home: { path: '/', uses, body: [button('load', 'handlers.load')] },
          list: { path: '/list', uses: ['sources.list'], body: [] },
        },
        {
          sources: { list: { request: 'requests.list', auto: true } },
          handlers: { load: steps },
        },
      );
      const answer = lateAnswer();
      const running = start(document, {
        answers: { list: uses.length === 0 ? [] : ['old', answer.answer] },
        requests: { list: READ_ONLY },
      });
      await settle();
      running.page.send('load', 'click');
      await settle();
      const waits = running.toasts.length === 0;
      answer.give('new');
      await settle();
      expect(running.toasts).toHaveLength(1);
      return waits;
    };

    expect(ruleWith('`reload` (`source`)')).toContain(
      'The next step waits for the data, but not for a source of another page.',
    );
    expect(await waitsWith(['sources.list'])).toBe(true);
    expect(await waitsWith([])).toBe(false);
  });

  it('sends no `change` for a step `formData`', async () => {
    const body = [
      input('name', { on: { change: 'handlers.count' } }),
      button('fill', 'handlers.fill'),
    ];
    const document = app(
      { home: { path: '/', body } },
      {
        handlers: {
          fill: [{ effect: 'formData', path: 'name', value: 'Ada' }],
          count: [{ effect: 'toast', level: 'info', text: 'change' }],
        },
      },
    );
    const { page, toasts } = start(document);
    page.send('fill', 'click');
    await settle();

    expect(ruleWith('`formData` (`path`, `value`)')).toContain('It sends no `change`.');
    expect((page.view().store.getState() as Json).data).toEqual({ name: 'Ada' });
    expect(toasts).toEqual([]);
  });

  itShows('One handler can serve many widgets:', async () => {
    const names = ['a', 'b', 'c'];
    /** Gives the inputs that a request checked, after the user left the three inputs quickly. */
    const checkedAfter = async (handlerOf: (name: string) => string): Promise<Json[]> => {
      const check = {
        effect: 'request',
        request: 'requests.check',
        args: { path: '{{ $event.widget.path }}' },
      };
      const body = names.map((name) =>
        input(name, { on: { blur: `handlers.${handlerOf(name)}` } }),
      );
      const handlers = Object.fromEntries(names.map((name) => [handlerOf(name), [check]]));
      const answers = names.map(() => lateAnswer());
      const running = start(app({ home: { path: '/', body } }, { handlers }), {
        answers: { check: answers.map(({ answer }) => answer) },
        requests: { check: READ_ONLY },
      });
      names.forEach((name) => running.page.send(name, 'blur'));
      await settle();
      answers.forEach(({ give }) => give({}));
      await settle();
      return argsOf(running, 'check').map(({ path }) => path);
    };

    expect(await checkedAfter(() => 'check')).toEqual(['a', 'c']);
    expect(await checkedAfter((name) => `check_${name}`)).toEqual(names);
  });

  it('gets the path of an input with the number of its row', async () => {
    const template = {
      kind: 'layout',
      type: 'stack',
      uid: 'row',
      children: [input('lines.items.amount', { on: { change: 'handlers.pick' } })],
    };
    const lines = [{ id: 1, amount: 'one' }];
    const body = [
      { kind: 'input', type: 'repeater', path: 'lines', defaultValue: lines, props: { template } },
    ];
    const pick = [{ effect: 'set', path: 'app.path', value: '{{ $event.widget.path }}' }];
    const { page, runtime } = start(
      app({ home: { path: '/', body } }, { app: { path: '' }, handlers: { pick } }),
    );
    await settle();
    page.type('lines.items.amount[0]', 'first');
    await settle();

    const { path } = runtime.getAppValues();
    expect(path).toBe('lines.0.amount');
    expect(ruleWith('One handler can serve many widgets')).toContain(
      `such as \`${path}\` in a row.`,
    );
  });

  itShows('After a failed save, show the messages at the inputs and also a toast', async () => {
    const messagesAfter = async (reason: Json): Promise<Json> => {
      const onError = [
        { effect: 'formErrors', issues: '{{ $error.fields ?? {} }}' },
        { effect: 'toast', level: 'error', text: '{{ $error.message }}' },
      ];
      const running = start(
        app(
          { home: { path: '/', body: [input('email'), button('save', 'handlers.save')] } },
          { handlers: { save: [{ ...save, onError }] } },
        ),
        { answers: { save: [refusal(reason)] } },
      );
      running.page.send('save', 'click');
      await settle();
      return [running.page.messages('email'), running.toasts.map((toast) => toast.text)];
    };

    expect(await messagesAfter({ message: 'Not saved', fields: { email: 'Taken' } })).toEqual([
      ['Taken'],
      ['Not saved'],
    ]);
    expect(await messagesAfter({ message: 'No connection' })).toEqual([[], ['No connection']]);
  });
});

describe('a dialog', () => {
  const required = { validator: { type: 'string', required: true } };

  itShows('`openDialog` with an `id` waits until the dialog closes.', async () => {
    const rule = RULES.find((text) => text.startsWith('`openDialog` with an `id` '));
    expect(rule).toContain('It is `null` when this step has no `result`, and when the user closed');
    const steps = [
      { effect: 'openDialog', id: 'answer', dialog: 'dialogs.ask' },
      {
        effect: 'set',
        path: 'app.last',
        value: "{{ $results.answer === null ? 'closed' : $results.answer }}",
      },
      { effect: 'toast', level: 'info', text: 'broken' },
      { effect: 'toast', level: 'info', text: 'correct', when: "$results.answer === 'yes'" },
    ];
    const document = app(
      { home: { path: '/', body: [button('open', 'handlers.open')] } },
      {
        app: { last: 'waits' },
        handlers: {
          open: steps,
          yes: [{ effect: 'closeDialog', result: 'yes' }],
          no: [{ effect: 'closeDialog' }],
        },
        dialogs: { ask: { body: [button('yes', 'handlers.yes'), button('no', 'handlers.no')] } },
      },
    );
    const { page, dialog, runtime, toasts } = start(document);
    page.send('open', 'click');
    await settle();
    expect(runtime.getAppValues()).toEqual({ last: 'waits' });

    runtime.view.closeDialog();
    await settle();
    expect(runtime.getAppValues()).toEqual({ last: 'closed' });
    expect(toasts.map((toast) => toast.text)).toEqual(['broken']);

    for (const [uid, last] of [
      ['no', 'closed'],
      ['yes', 'yes'],
    ]) {
      page.send('open', 'click');
      await settle();
      dialog.send(uid, 'click');
      await settle();
      expect(runtime.getAppValues()).toEqual({ last });
    }
    expect(toasts.map((toast) => toast.text)).toEqual(['broken', 'broken', 'broken', 'correct']);
  });

  itShows('`closeDialog` does not check the inputs of the dialog.', async () => {
    const dialogIsOpenAfter = async (steps: Json[]): Promise<boolean> => {
      const document = app(
        { home: { path: '/', body: [button('open', 'handlers.open')] } },
        {
          handlers: { open: [{ effect: 'openDialog', dialog: 'dialogs.ask' }], close: steps },
          dialogs: { ask: { body: [input('name', required), button('close', 'handlers.close')] } },
        },
      );
      const { page, dialog, runtime } = start(document);
      page.send('open', 'click');
      await settle();
      dialog.send('close', 'click');
      await settle();
      return runtime.view.surfaces().length === 2;
    };

    expect(await dialogIsOpenAfter([{ effect: 'closeDialog' }])).toBe(false);
    expect(await dialogIsOpenAfter([{ effect: 'validate' }, { effect: 'closeDialog' }])).toBe(true);
  });

  itShows('Start the request that deletes or saves in the handler of the button', async () => {
    /** Leaves an input whose handler opens a dialog, and then clicks on its button. */
    const callsWith = async (later: Json[], inDialog: Json[]): Promise<string> => {
      const document = app(
        { home: { path: '/', body: [input('name', { on: { blur: 'handlers.ask' } })] } },
        {
          handlers: {
            ask: [{ effect: 'openDialog', id: 'answer', dialog: 'dialogs.ask' }, ...later],
            yes: [...inDialog, { effect: 'closeDialog', result: true }],
          },
          dialogs: { ask: { body: [button('yes', 'handlers.yes')] } },
        },
      );
      const running = start(document, { answers: { save: [{}] } });
      running.page.send('name', 'blur');
      await settle();
      running.dialog.send('yes', 'click');
      await settle();
      return running.calls.length === 1 ? 'runs' : codesOf(running).join();
    };
    const save = { effect: 'request', request: 'requests.save' };

    expect(await callsWith([save], [])).toBe('REQUEST_NOT_ALLOWED');
    expect(await callsWith([], [save])).toBe('runs');
  });

  itShows('To delete the record of a page with a `draft`, use this order', async () => {
    const close = { effect: 'closeDialog' };
    const navigate = { effect: 'navigate', page: 'pages.list' };
    const remove = {
      effect: 'request',
      request: 'requests.remove',
      args: { id: '{{ $dialog.id }}' },
      onError: [{ effect: 'toast', level: 'error', text: 'failed' }],
    };
    /** Gives the app at the moment when it asks the user about the text that is not saved. */
    const appWithQuestion = async (steps: Json[]): Promise<TestApp> => {
      const document = app(
        {
          home: {
            path: '/',
            uses: ['sources.order'],
            draft: { from: 'sources.order' },
            body: [input('name'), button('delete', 'handlers.ask')],
          },
          list: { path: '/list', body: [] },
        },
        {
          sources: { order: { request: 'requests.get' } },
          handlers: {
            ask: [{ effect: 'openDialog', dialog: 'dialogs.ask', context: { id: 'o1' } }],
            remove: steps,
          },
          dialogs: { ask: { body: [button('yes', 'handlers.remove')] } },
        },
      );
      const running = start(document, {
        answers: { get: [{ name: 'Ada' }], remove: [{}] },
        requests: { get: READ_ONLY },
      });
      await settle();
      running.page.type('name', 'Bea');
      running.page.send('delete', 'click');
      await settle();
      running.dialog.send('yes', 'click');
      await settle();
      expect(running.runtime.view.leaveQuestion()).not.toBeNull();
      return running;
    };

    const broken = await appWithQuestion([remove, close, navigate]);
    expect(argsOf(broken, 'remove')).toEqual([{ id: 'o1' }]);

    // A user who stays on the page keeps the record, and the handler has no failure.
    for (const [answer, args] of [
      ['leave', [{ id: 'o1' }]],
      ['stay', []],
    ] as const) {
      const running = await appWithQuestion([close, navigate, remove]);
      expect(argsOf(running, 'remove')).toEqual([]);
      running.runtime.view.answerLeave(answer);
      await settle();
      expect([answer, argsOf(running, 'remove')]).toEqual([answer, args]);
      expect(running.toasts).toEqual([]);
    }
  });
});

describe('an operation', () => {
  const box = {
    kind: 'layout',
    type: 'stack',
    uid: 'box',
    include: { when: '$form.name === 1' },
    children: [input('name', { uid: 'name', label: 'Name', on: { change: 'handlers.save' } })],
  };
  const document: AppDocument = app(
    { home: { path: '/', body: [box] } },
    { handlers: { save: [{ effect: 'validate' }] } },
  );
  const page = 'pages.home';
  const apply = (operations: Json[]): Json => {
    const result = applyOperations(document, operations as AppPatchOperation[], {
      catalog: CATALOG,
    });
    expect(result.issues).toEqual([]);
    return result.ok ? result.value : undefined;
  };

  itShows('`upsertWidget` removes each key that you do not send', () => {
    const widget = { kind: 'layout', type: 'stack', uid: 'box' };
    const [replaced] = apply([{ op: 'upsertWidget', page, widget }]).pages.home.body;
    const [emptied] = apply([{ op: 'upsertWidget', page, widget: { ...widget, children: [] } }]) //
      .pages.home.body;

    expect(replaced).toEqual({ ...widget, children: box.children });
    expect(emptied).toEqual({ ...widget, children: [] });
  });

  itShows('When you change the `uid` of a widget,', () => {
    const pathsAfter = (widget: Json): string[] => {
      const operations = [{ op: 'upsertWidget', page, widget, after: 'name' }];
      const [{ children }] = apply(operations).pages.home.body;
      return children.map(({ path }: Json) => path);
    };

    expect(pathsAfter(input('fullName', { uid: 'fullName' }))).toEqual(['name', 'fullName']);
    expect(pathsAfter(input('fullName'))).toEqual(['name', 'fullName']);
  });

  it('moves a widget that the page has already, with `after` or `before`', () => {
    const uidsAfter = (place: Json): Json[] => {
      const widget = { ...box, children: undefined };
      const other = text('title', 'A');
      const [first, second] = apply([
        { op: 'upsertWidget', page, widget: other, after: 'box' },
        { op: 'upsertWidget', page, widget: JSON.parse(JSON.stringify(widget)), ...place },
      ]).pages.home.body;
      return [first.uid, second.uid];
    };

    expect(ruleWith('`after` or `before` names')).toContain('An old widget moves there.');
    expect(uidsAfter({})).toEqual(['box', 'title']);
    expect(uidsAfter({ after: 'title' })).toEqual(['title', 'box']);
  });

  itShows('When you remove a widget, also remove the handler', () => {
    const changed = apply([{ op: 'removeWidget', page, uid: 'name' }]);

    expect(changed.handlers).toEqual(document.handlers);
  });
});
