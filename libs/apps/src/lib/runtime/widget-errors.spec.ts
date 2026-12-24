import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AppRuntimeIssue, AppWidgetError } from './app-runtime-issue.js';
import type { PageRuntimeOptions } from './app-runtime-options.js';
import { WHERE_CAUSE_IS } from './secrets/cause-of-expression.js';
import { issuesOfErrors, widgetErrorsOf, wordsForPlace } from './surface/surface-errors.js';
import { openPage } from './testing/open-page.js';
import { input, type Json, repeater, text } from './testing/widgets.js';

/** An expression that throws while an input has a text. */
const throwsFor = (path: string) => `{{ $form.${path} && $form.${path}.length.map(part => part) }}`;

function open(body: Json[], data: Json = {}, options: Partial<PageRuntimeOptions> = {}) {
  const issues: AppRuntimeIssue[] = [];
  const lists: (readonly AppWidgetError[])[] = [];
  const opened = openPage(body, {
    data,
    onIssue: (issue) => issues.push(issue),
    onWidgetErrors: (errors) => lists.push(errors),
    ...options,
  });
  return { ...opened, issues, lists };
}

describe('the errors of the widgets', () => {
  beforeEach(() => {
    // Core writes a line for some of the errors.
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('come as a list at the first `start()`, also with no error, and not at the next one', () => {
    const { runtime, lists } = open([input('name')]);
    expect(lists).toEqual([]);

    runtime.start();
    runtime.stop();
    runtime.start();

    expect(lists).toEqual([[]]);
  });

  it('come in one list for one change, in the order of the page, and the list is empty at the end', () => {
    const body = [
      input('name'),
      text('third', throwsFor('name')),
      text('first', throwsFor('name')),
      input('other'),
      text('second', throwsFor('name')),
    ];
    const { runtime, form, lists } = open(body);
    runtime.start();

    form.type('name', 'Ada');
    form.type('name', 'Linus');
    form.type('other', 'x');
    form.type('name', '');

    expect(lists.map((list) => list.map(({ uid }) => uid))).toEqual([
      [],
      ['third', 'first', 'second'],
      [],
    ]);
  });

  it('have the keys and the message of the issue, and no typed value', () => {
    const { runtime, form, lists, issues } = open([
      input('name'),
      text('total', throwsFor('name')),
    ]);
    runtime.start();

    form.type('name', 'Confidential');

    const issue = {
      code: 'WIDGET_ERROR',
      severity: 'error',
      message:
        'The widget "total" has an error in "props.value": the expression throws. The option ' +
        '"devTools: true" writes the cause to the console. The cause can have a value that the user ' +
        'typed.',
      path: '/body/1',
      uid: 'total',
    };
    expect(issues).toEqual([issue]);
    expect(lists.at(-1)).toEqual([issue]);
    expect(JSON.stringify([issues, lists])).not.toContain('Confidential');
  });

  const LIST = '[1,2,3,4,5,6,7,8,9,10,11,12]';
  const ROWS = Array.from({ length: 2000 }, () => 1);
  const throwingValidator = () => ({
    '~standard': {
      version: 1 as const,
      vendor: 'spec',
      validate: () => {
        throw new Error('Confidential');
      },
    },
  });

  const IN_CONSOLE = 'The form component writes the cause to the console.';

  it.each<[string, Json, string, Partial<PageRuntimeOptions>, string?]>([
    [
      'the condition throws',
      input('x', { readonly: { when: '$form.name && $form.name.length.map(part => part)' } }),
      'readonly.when',
      {},
    ],
    [
      'the expression is not allowed, or it needs too much work',
      text('x', '{{ $form.name && $meta.rows.map(a => $meta.rows.map(b => b).length).length }}'),
      'props.value',
      { values: { rows: ROWS } },
      IN_CONSOLE,
    ],
    [
      'the value is too large',
      text('x', `{{ $form.name && ${LIST} }}`),
      'props.value',
      { limits: { valuePlaces: 5 } },
      IN_CONSOLE,
    ],
    [
      'the expressions of the page need too much work, and the page did not reach this widget',
      text('x', `{{ $form.name && ${LIST}.map(n => n).length }}`),
      'props.value',
      { limits: { steps: 5 } },
      IN_CONSOLE,
    ],
    [
      'the validator throws',
      input('x', { validator: { type: 'string' }, defaultValue: 'a' }),
      'validator',
      { validator: throwingValidator },
    ],
  ])('say in words that %s', (fault, widget, field, options, where = WHERE_CAUSE_IS) => {
    const { runtime, form, issues } = open([input('name'), widget], {}, options);
    runtime.start();

    form.type('name', 'Confidential');
    form.submit();

    expect(issues.map(({ message }) => message)).toEqual([
      `The widget "x" has an error in "${field}": ${fault}. ${where}`,
    ]);
  });

  it('come in the order of the page, also when the form found them in another one', () => {
    const { form } = open([text('first', 'a'), text('second', 'b'), text('third', 'c')]);
    const state = form.view().store.getState();
    const error = { code: 12, message: 'Confidential', hasGoodUpdate: false };
    const errors = { third: error, first: error, second: error };

    const entries = widgetErrorsOf(
      { ...state, instances: { ...state.instances, errors } },
      { place: { page: 'pages.order' }, pointer: '/pages/order', pointers: new Map() },
    );

    // The form can name no key, and the document has no place for a widget with an unknown name.
    expect(entries).toStrictEqual(
      ['first', 'second', 'third'].map((uid) => ({
        code: 'WIDGET_ERROR',
        severity: 'error',
        message:
          `The widget "${uid}" of the page "order" has an error: the value cannot be computed. ` +
          WHERE_CAUSE_IS,
        page: 'pages.order',
        uid,
      })),
    );
  });

  describe('of a computation that is too large', () => {
    const page = { page: 'pages.order' } as const;
    const entry = (uid: string, code: AppWidgetError['code']): AppWidgetError => ({
      code,
      severity: 'error',
      message: `Message of ${uid}`,
      ...page,
      uid,
    });

    it('give one issue for the page when no widget has it', () => {
      const issues = issuesOfErrors([entry('a', 'WIDGET_ERROR')], true, {
        place: page,
        pointer: '/pages/order',
        pointers: new Map(),
      });

      expect([...issues.values()]).toStrictEqual([
        entry('a', 'WIDGET_ERROR'),
        {
          code: 'COMPUTATION_TOO_LARGE',
          severity: 'error',
          message: 'The expressions of the page "order" need too much work.',
          path: '/pages/order',
          ...page,
        },
      ]);
    });

    it('have no place for one page body', () => {
      const issues = issuesOfErrors([], true, { place: {}, pointer: '', pointers: new Map() });

      expect([...issues.values()]).toStrictEqual([
        {
          code: 'COMPUTATION_TOO_LARGE',
          severity: 'error',
          message: 'The expressions need too much work.',
        },
      ]);
    });

    it('give the issue of the first widget only', () => {
      const errors = ['a', 'b'].map((uid) => entry(uid, 'COMPUTATION_TOO_LARGE'));

      const issues = issuesOfErrors(errors, true, {
        place: page,
        pointer: '/pages/order',
        pointers: new Map(),
      });

      expect([...issues.values()]).toStrictEqual([errors[0]]);
    });
  });

  it('name the page or the dialog of an app', () => {
    expect(wordsForPlace({ page: 'pages.order' })).toBe(' of the page "order"');
    expect(wordsForPlace({ dialog: 'dialogs.edit' })).toBe(' of the dialog "edit"');
    expect(wordsForPlace({})).toBe('');
  });

  it('give one issue when the error starts, and one more when it starts again', () => {
    const { runtime, form, issues } = open([input('name'), text('total', throwsFor('name'))]);
    runtime.start();

    form.type('name', 'a');
    form.type('name', 'b');
    expect(issues).toHaveLength(1);
    form.type('name', '');
    form.type('name', 'c');

    expect(issues).toHaveLength(2);
  });

  it('have one entry for each row and one issue for the widget of all rows', () => {
    const { runtime, lists, issues } = open(
      [
        repeater('teams', [
          repeater('teams.items.people', [
            input('teams.items.people.items.name'),
            text('greeting', '{{ $item.name && $item.name.length.map(part => part) }}'),
          ]),
        ]),
      ],
      { teams: [{ people: [{ name: '' }, { name: 'Ada' }] }, { people: [{ name: 'Linus' }] }] },
    );
    runtime.start();

    expect(lists[0].map(({ uid, row }) => [uid, row])).toEqual([
      ['greeting', { index: 1, indexes: [0, 1], path: 'teams.0.people.1' }],
      ['greeting', { index: 0, indexes: [1, 0], path: 'teams.1.people.0' }],
    ]);
    expect(issues).toHaveLength(1);
    expect(issues[0]).toMatchObject({
      uid: 'greeting',
      path: '/body/0/props/template/children/0/props/template/children/1',
    });
    expect(issues[0]).not.toHaveProperty('row');
  });

  it('give the host a list that it can change', () => {
    const { runtime, form, lists, issues } = open(
      [input('name'), text('total', throwsFor('name')), text('shown', '{{ $form.name }}')],
      { name: 'Ada' },
    );
    runtime.start();

    // The runtime compares the messages of its own list to see a new fault.
    lists[0][0].message = 'Changed by the host';
    form.type('name', 'Linus');
    (lists[0] as AppWidgetError[]).pop();
    form.type('name', 'Grace');

    expect(lists).toHaveLength(1);
    expect(issues).toHaveLength(1);
  });

  it('do not have a widget whose code did not load, because the health says it', () => {
    const { runtime, form, lists } = open([input('name')]);
    runtime.start();
    vi.useFakeTimers();

    form.failToLoad();
    vi.runAllTimers();
    form.failToLoad();

    expect(form.view().health.status).toBe('errored');
    expect(lists).toEqual([[]]);
  });
});
