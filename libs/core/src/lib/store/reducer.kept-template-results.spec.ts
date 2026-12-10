import { type StandardSchemaV1 } from '@standard-schema/spec';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { type CompiledExpression, forEachCompiledWidget } from '../compile/compiled-form';
import { type ValidatorFn } from '../form-validator';
import { type FormWidget } from '../form-widget';
import { type I18nTranslator, type TranslationKey } from '../i18n';
import { instancesByUid } from '../instances/instances-by-uid';
import { keptResultOf, NO_KEPT_RESULT } from '../instances/kept-results';
import { type ExpressionFunctions } from '../shared';
import { type Action } from './actions';
import { createInitialState, type DerivedWidget, type FormHealth, type State } from './model';
import { reducer } from './reducer';

/**
 * When the form evaluates a value that is exactly one `{{ }}`, checked through the reducer. The
 * form keeps the result, and it evaluates the expression again only when a value that the
 * expression reads is another one, or when the language changes.
 *
 * Run: npx vitest run --config libs/core/vite.config.ts src/lib/store/reducer.kept-template-results.spec.ts
 */

// -----------------------------------------------------------------------------
// Test helpers
// -----------------------------------------------------------------------------

/**
 * Two rules are supported. `required`: an empty value gives the message `required`. `fails`:
 * every value gives the text of the rule as the message.
 */
const validators: ValidatorFn<{ required?: boolean; fails?: string }> = (
  validator,
): StandardSchemaV1 => ({
  '~standard': {
    version: 1,
    vendor: 'reducer-spec',
    validate: (value: unknown) => {
      if (validator?.fails !== undefined) {
        return { issues: [{ message: validator.fails }] };
      }
      const isEmpty = value === undefined || value === null || value === '';
      if (validator?.required && isEmpty) {
        return { issues: [{ message: 'required' }] };
      }
      return { value };
    },
  },
});

/** A translator whose language can change. A translation is `<language>:<key>`. */
const makeTranslator = () => {
  let lang = 'en-US';
  return {
    get lang() {
      return lang;
    },
    setLang(nextLang: string) {
      lang = nextLang;
    },
    translate(key: TranslationKey): string {
      return `${lang}:${key}`;
    },
    subscribe(): () => void {
      return () => undefined;
    },
  } satisfies I18nTranslator & Record<string, unknown>;
};

type Scenario = {
  /** The widgets of the form. */
  form: Record<string, unknown>[];
  states?: Record<string, string>;
  data?: Record<string, unknown>;
  meta?: Record<string, unknown>;
  functions?: ExpressionFunctions;
  metaScopeRoots?: readonly string[];
  translator?: I18nTranslator;
};

const setData = (data: Record<string, unknown>): Action => ({
  type: 'SET_DATA',
  payload: { data },
});

const setMeta = (meta: Record<string, unknown>): Action => ({
  type: 'SET_META',
  payload: { meta },
});

const setWidgetData = (path: string, data: unknown): Action => ({
  type: 'SET_WIDGET_DATA',
  payload: { path, data },
});

const replaceWith = (formDef: Record<string, unknown>): Action => ({
  type: 'REPLACE_DEFINITION',
  payload: { formDef },
});

const setLanguage = (lang: string): Action => ({ type: 'SET_LANGUAGE', payload: { lang } });

const overrideProp = (uid: string, prop: string, value: unknown): Action => ({
  type: 'OVERRIDE_WIDGET_PROP',
  payload: { uid, prop, value },
});

const setHealth = (formHealth: FormHealth): Action => ({
  type: 'SET_FORM_HEALTH',
  payload: { formHealth },
});

const validateAllAction: Action = { type: 'VALIDATE_ALL' };

/** The two actions that a binding sends for one typed character. */
const keyPress = (path: string, value: string): Action[] => [
  { type: 'SET_WIDGET_DATA', payload: { path, data: value } },
  { type: 'ATTEMPT_VALIDATION', payload: { reason: 'change', path, uid: path } },
];

/**
 * Sends `INITIALIZE`, `SET_META` when the scenario has a meta, and `SET_DATA` to a new reducer.
 *
 * @returns The state after these actions, and the reducer for a test that sends more actions.
 */
const start = ({
  form,
  states,
  data = {},
  meta,
  functions = {},
  metaScopeRoots,
  translator = makeTranslator(),
}: Scenario) => {
  const reduce = reducer({
    validators: validators as ValidatorFn<any>,
    validateOn: 'eager',
    localization: translator,
    functions,
    metaScopeRoots,
  });
  const actions: Action[] = [
    {
      type: 'INITIALIZE',
      payload: { formName: 'test-form', formDef: states ? { states, form } : { form } },
    },
    ...(meta === undefined ? [] : [setMeta(meta)]),
    setData(data),
  ];
  return { state: actions.reduce(reduce, createInitialState('en-US')), reduce };
};

/** The computed widget of a uid. `undefined` while the widget is hidden or the form has an error. */
const calculatedOf = (state: State, uid: string) =>
  instancesByUid(state.instances).get(uid)?.calculated as DerivedWidget<FormWidget<string>>;

/** The computed props of a uid. */
const propsOf = (state: State, uid: string): Record<string, unknown> =>
  calculatedOf(state, uid).current.props as Record<string, unknown>;

/** The `source` of the widget instance of a uid, which is the key of its kept results. */
const sourceOf = (state: State, uid: string) =>
  instancesByUid(state.instances).get(uid)?.source as FormWidget<string>;

/** The compiled expression of a prop of a uid, for a value that is exactly one `{{ }}`. */
const expressionOfProp = (state: State, uid: string, key: string): CompiledExpression => {
  let expression: CompiledExpression | undefined;
  forEachCompiledWidget(state.compiled.root, (widget) => {
    const value = widget.propFields.find((field) => field.key === key)?.candidates[0].value;
    if (widget.source.uid === uid && value?.kind === 'expression') {
      expression = value.expression;
    }
  });
  if (expression === undefined) {
    throw new Error(`The widget ${uid} has no prop ${key} that is exactly one {{ }}`);
  }
  return expression;
};

const textInput = (uid: string, fields: Record<string, unknown> = {}) => ({
  uid,
  kind: 'input',
  type: 'textinput',
  path: uid,
  label: uid,
  ...fields,
});

const required = { validator: { required: true } };

/** A display widget with the uid `list`. */
const list = (props: Record<string, unknown>, fields: Record<string, unknown> = {}) => ({
  uid: 'list',
  kind: 'display',
  type: 'list',
  props,
  ...fields,
});

/** A repeater whose uid is also its path, with the row layout `<uid>Row`. */
const repeater = (uid: string, rowWidgets: Record<string, unknown>[]) => ({
  uid,
  kind: 'input',
  type: 'repeater',
  path: uid,
  props: { template: { uid: `${uid}Row`, kind: 'layout', type: 'flex', children: rowWidgets } },
});

/**
 * @returns Host functions that count their calls, and a function that gives the number of calls
 *   that a run makes.
 */
const makeCountedFunctions = () => {
  let calls = 0;
  const functions = {
    /** Returns its argument. */
    same: (value: unknown) => {
      calls += 1;
      return value;
    },
    /** Returns a new list with the items of its argument. */
    copy: (items: unknown[]) => {
      calls += 1;
      return [...items];
    },
  };
  const callsOf = (run: () => void): number => {
    const callsBefore = calls;
    run();
    return calls - callsBefore;
  };
  return { functions, callsOf };
};

// -----------------------------------------------------------------------------
// Tests
// -----------------------------------------------------------------------------

describe('reducer: the kept result of a value that is exactly one {{ }}', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe('while the values that the expression reads are the same', () => {
    it('does not evaluate again for a key press in another input', () => {
      const { functions, callsOf } = makeCountedFunctions();
      const { state, reduce } = start({
        form: [textInput('search'), list({ rows: '{{ $fn.copy($meta.rows) }}' })],
        meta: { rows: [{ id: 1 }, { id: 2 }] },
        functions,
      });
      let after = state;

      const calls = callsOf(() => {
        after = keyPress('search', 'a').reduce(reduce, state);
      });

      expect(calls).toBe(0);
      expect(propsOf(after, 'list')['rows']).toEqual([{ id: 1 }, { id: 2 }]);
    });

    it('gives the same object for a result that two evaluations build as two objects', () => {
      const { state, reduce } = start({
        form: [textInput('search'), list({ day: '{{ $fn.dayOf($meta.stamp) }}' })],
        meta: { stamp: 86_400_000 },
        functions: { dayOf: (stamp: number) => new Date(stamp) },
      });

      const after = keyPress('search', 'a').reduce(reduce, state);

      expect(propsOf(after, 'list')['day']).toBeInstanceOf(Date);
      expect(propsOf(after, 'list')['day'] === propsOf(state, 'list')['day']).toBe(true);
      expect(calculatedOf(after, 'list') === calculatedOf(state, 'list')).toBe(true);
    });

    it('evaluates an expression that reads no value one time', () => {
      const { functions, callsOf } = makeCountedFunctions();
      let state = createInitialState('en-US');

      const calls = callsOf(() => {
        state = start({
          form: [textInput('search'), list({ rows: '{{ $fn.same(7) }}' })],
          meta: { mode: 'edit' },
          functions,
        }).state;
      });

      expect(calls).toBe(1);
      expect(propsOf(state, 'list')['rows']).toBe(7);
    });

    it('keeps one result for each value of a key with a state suffix', () => {
      const { functions, callsOf } = makeCountedFunctions();
      const { state, reduce } = start({
        states: { vip: '$form.vip === true' },
        form: [
          textInput('search'),
          list({ rows: '{{ $fn.same($meta.all) }}', 'rows.vip': '{{ $fn.same($meta.best) }}' }),
        ],
        meta: { all: ['a', 'b'], best: ['a'] },
        functions,
      });
      let vip = state;
      let back = state;

      const callsToVip = callsOf(() => {
        vip = reduce(state, setData({ vip: true }));
      });
      const callsBack = callsOf(() => {
        back = reduce(vip, setData({ vip: false }));
      });

      expect(propsOf(vip, 'list')['rows']).toEqual(['a']);
      expect(propsOf(back, 'list')['rows']).toEqual(['a', 'b']);
      expect(callsToVip).toBe(1);
      expect(callsBack).toBe(0);
    });

    it('keeps the result of the definition while an override replaces the prop', () => {
      const { functions, callsOf } = makeCountedFunctions();
      const { state, reduce } = start({
        form: [textInput('search'), list({ rows: '{{ $fn.same($meta.rows) }}' })],
        meta: { rows: ['a'] },
        functions,
      });
      let overridden = state;
      let restored = state;

      const calls = callsOf(() => {
        overridden = reduce(state, overrideProp('list', 'rows', ['z']));
        restored = reduce(overridden, overrideProp('list', 'rows', undefined));
      });

      expect(propsOf(overridden, 'list')['rows']).toEqual(['z']);
      expect(propsOf(restored, 'list')['rows']).toEqual(['a']);
      expect(calls).toBe(0);
    });

    it('does not evaluate again when the host changes a value of a meta scope root in place', () => {
      const { functions, callsOf } = makeCountedFunctions();
      const sources = { customers: ['Ada'] };
      const { state, reduce } = start({
        form: [list({ count: '{{ $fn.same($sources.customers.length) }}' })],
        meta: { sources },
        functions,
        metaScopeRoots: ['sources'],
      });
      let sameObject = state;
      let newObject = state;

      sources.customers.push('Grace');
      const callsForSameObject = callsOf(() => {
        sameObject = reduce(state, setMeta({ sources }));
      });
      const callsForNewObject = callsOf(() => {
        newObject = reduce(sameObject, setMeta({ sources: { ...sources } }));
      });

      expect(callsForSameObject).toBe(0);
      expect(propsOf(sameObject, 'list')['count']).toBe(1);
      expect(callsForNewObject).toBe(1);
      expect(propsOf(newObject, 'list')['count']).toBe(2);
    });
  });

  describe('when a value that the expression reads is another one', () => {
    it('evaluates one time for a key press when the expression reads $form', () => {
      const { functions, callsOf } = makeCountedFunctions();
      const { state, reduce } = start({
        form: [textInput('search'), list({ rows: '{{ $fn.copy($form.items) }}' })],
        data: { items: ['a', 'b'] },
        functions,
      });
      let after = state;

      const calls = callsOf(() => {
        after = keyPress('search', 'a').reduce(reduce, state);
      });

      expect(calls).toBe(1);
      // The new list is equal to the list of before, so the widget keeps its object.
      expect(calculatedOf(after, 'list') === calculatedOf(state, 'list')).toBe(true);
    });

    it('evaluates again after SET_META when the expression reads $meta', () => {
      const { functions, callsOf } = makeCountedFunctions();
      const { state, reduce } = start({
        form: [textInput('search'), list({ rows: '{{ $fn.same($meta.rows) }}' })],
        meta: { rows: ['a'] },
        functions,
      });
      let after = state;

      const callsForData = callsOf(() => {
        after = reduce(state, setData({ search: 'x' }));
      });
      const callsForMeta = callsOf(() => {
        after = reduce(after, setMeta({ rows: ['a', 'b'] }));
      });

      expect(callsForData).toBe(0);
      expect(callsForMeta).toBe(1);
      expect(propsOf(after, 'list')['rows']).toEqual(['a', 'b']);
    });

    it('evaluates again only when the host gives another object for a meta scope root', () => {
      const { functions, callsOf } = makeCountedFunctions();
      const sources = { customers: ['Ada'] };
      const { state, reduce } = start({
        form: [list({ rows: '{{ $fn.same($sources.customers) }}' })],
        meta: { sources, mode: 'view' },
        functions,
        metaScopeRoots: ['sources'],
      });
      let after = state;

      const callsForSameObject = callsOf(() => {
        after = reduce(state, setMeta({ sources, mode: 'edit' }));
      });
      const callsForNewObject = callsOf(() => {
        after = reduce(after, setMeta({ sources: { customers: ['Ada', 'Grace'] }, mode: 'edit' }));
      });

      expect(callsForSameObject).toBe(0);
      expect(callsForNewObject).toBe(1);
      expect(propsOf(after, 'list')['rows']).toEqual(['Ada', 'Grace']);
    });

    it('evaluates again only when a message of $errors changes', () => {
      const { functions, callsOf } = makeCountedFunctions();
      const { state, reduce } = start({
        form: [
          textInput('name', required),
          textInput('search'),
          list({ errors: '{{ $fn.same($errors) }}' }),
        ],
        functions,
      });
      const validated = reduce(state, validateAllAction);
      expect(propsOf(validated, 'list')['errors']).toEqual({ name: ['required'] });
      let after = validated;

      const callsWithSameMessages = callsOf(() => {
        after = keyPress('search', 'a').reduce(reduce, validated);
      });
      const callsWithNewMessages = callsOf(() => {
        after = keyPress('name', 'Ada').reduce(reduce, after);
      });

      expect(callsWithSameMessages).toBe(0);
      expect(callsWithNewMessages).toBeGreaterThan(0);
      expect(propsOf(after, 'list')['errors']).toEqual({});
    });

    it('evaluates again only in the row whose $item is another one', () => {
      const { functions, callsOf } = makeCountedFunctions();
      const { state, reduce } = start({
        form: [
          repeater('people', [
            textInput('people.items.name'),
            {
              uid: 'tags',
              kind: 'display',
              type: 'list',
              props: { rows: '{{ $fn.same($item.tags) }}' },
            },
          ]),
        ],
        data: {
          people: [
            { name: 'Ada', tags: ['a'] },
            { name: 'Grace', tags: ['g'] },
            { name: 'Linus', tags: ['l'] },
          ],
        },
        functions,
      });
      let after = state;

      const calls = callsOf(() => {
        after = keyPress('people.1.name', 'Hopper').reduce(reduce, state);
      });

      expect(calls).toBe(1);
      expect(propsOf(after, 'tags[0]')['rows']).toEqual(['a']);
      expect(propsOf(after, 'tags[1]')['rows']).toEqual(['g']);
      expect(propsOf(after, 'tags[2]')['rows']).toEqual(['l']);
    });

    it('evaluates an expression that reads $index one time for each row', () => {
      const { functions, callsOf } = makeCountedFunctions();
      const { state, reduce } = start({
        form: [
          textInput('search'),
          repeater('people', [
            {
              uid: 'place',
              kind: 'display',
              type: 'list',
              props: { rows: '{{ $fn.same($index) }}' },
            },
          ]),
        ],
        data: { people: [{}, {}] },
        functions,
      });
      let after = state;

      const callsForKeyPress = callsOf(() => {
        after = keyPress('search', 'a').reduce(reduce, state);
      });
      const callsForNewRow = callsOf(() => {
        after = reduce(after, setData({ search: 'a', people: [{}, {}, {}] }));
      });

      expect(callsForKeyPress).toBe(0);
      expect(callsForNewRow).toBe(1);
      expect(propsOf(after, 'place[0]')['rows']).toBe(0);
      expect(propsOf(after, 'place[2]')['rows']).toBe(2);
    });

    it('gives the new object of a result that the form cannot compare', () => {
      const { state, reduce } = start({
        form: [textInput('search'), list({ day: '{{ $fn.dayOf($form.stamp) }}' })],
        data: { stamp: 86_400_000 },
        functions: { dayOf: (stamp: number) => new Date(stamp) },
      });

      const written = reduce(state, keyPress('search', 'a')[0]);
      const after = reduce(written, keyPress('search', 'a')[1]);

      expect(propsOf(written, 'list')['day'] === propsOf(state, 'list')['day']).toBe(false);
      expect(propsOf(after, 'list')['day'] === propsOf(written, 'list')['day']).toBe(true);
    });
  });

  describe('a row of the data that the app changes in place', () => {
    /** A row widget with the uid `count`, whose values read the tags of the row. */
    const tagCount = {
      uid: 'count',
      kind: 'display',
      type: 'list',
      props: {
        count: '{{ $item.tags.length }}',
        summary: '{{ $fn.summary($item) }}',
        whole: '{{ $form.people[$index].tags.length }}',
        text: 'Tags: {{ $item.tags.length }}',
      },
    };
    const summary = (item: { tags: string[] }) => `${item.tags.length} tags`;
    const propsWithTwoTags = { count: 2, summary: '2 tags', whole: 2, text: 'Tags: 2' };

    it('evaluates a value that reads $item again after SET_DATA with the same data object', () => {
      const data = { search: '', people: [{ tags: ['a'] }] };
      const { state, reduce } = start({
        form: [textInput('search'), repeater('people', [tagCount])],
        data,
        functions: { summary },
      });
      expect(propsOf(state, 'count[0]')['count']).toBe(1);

      data.people[0].tags.push('b');
      const after = reduce(state, setData(data));

      expect(propsOf(after, 'count[0]')).toEqual(propsWithTwoTags);
    });

    it('evaluates a value that reads $item again after SET_DATA with a copy of the root', () => {
      const data = { search: '', people: [{ tags: ['a'] }] };
      const { state, reduce } = start({
        form: [textInput('search'), repeater('people', [tagCount])],
        data,
        functions: { summary },
      });

      data.people[0].tags = [...data.people[0].tags, 'b'];
      const after = reduce(state, setData({ ...data, search: 'x' }));

      expect(propsOf(after, 'count[0]')).toEqual(propsWithTwoTags);
    });

    it('evaluates a value that reads $item one time for each SET_DATA, also for the rows of before', () => {
      const { functions, callsOf } = makeCountedFunctions();
      const people = [{ tags: ['a'] }, { tags: ['g'] }];
      const { state, reduce } = start({
        form: [
          textInput('search'),
          repeater('people', [
            {
              uid: 'tags',
              kind: 'display',
              type: 'list',
              props: { rows: '{{ $fn.same($item.tags) }}' },
            },
          ]),
        ],
        data: { search: '', people },
        functions,
      });
      let after = state;

      const callsForData = callsOf(() => {
        after = reduce(state, setData({ search: 'x', people }));
      });
      const callsForKeyPress = callsOf(() => {
        after = keyPress('search', 'xy').reduce(reduce, after);
      });

      expect(callsForData).toBe(2);
      expect(callsForKeyPress).toBe(0);
      // Each new result is the list of before, so each row widget keeps its object.
      expect(calculatedOf(after, 'tags[0]') === calculatedOf(state, 'tags[0]')).toBe(true);
      expect(calculatedOf(after, 'tags[1]') === calculatedOf(state, 'tags[1]')).toBe(true);
    });

    it('does not evaluate a value that reads $item again while the form gets no SET_DATA', () => {
      const data = { search: '', people: [{ tags: ['a'] }] };
      const { state, reduce } = start({
        form: [textInput('search'), repeater('people', [tagCount])],
        data,
        functions: { summary },
      });

      // A change in place. `$item` stays the same object until the next SET_DATA, because the
      // key press below is in another input.
      data.people[0].tags.push('b');
      const afterKeyPress = keyPress('search', 'q').reduce(reduce, state);
      const afterData = reduce(afterKeyPress, setData(data));

      expect(propsOf(afterKeyPress, 'count[0]')['count']).toBe(1);
      expect(propsOf(afterKeyPress, 'count[0]')['summary']).toBe('1 tags');
      expect(propsOf(afterData, 'count[0]')).toEqual(propsWithTwoTags);
    });

    it('evaluates a value that reads $item again after a SET_DATA whose computation failed before the row', () => {
      const data = { search: '', people: [{ tags: ['a'] }], broken: [] as unknown[] };
      const { state, reduce } = start({
        form: [
          textInput('search'),
          // Fails the whole computation with code 11 while `broken` has a row.
          repeater('broken', [textInput('brokenName', { path: 'other.items.name' })]),
          repeater('people', [tagCount]),
        ],
        data,
        functions: { summary },
      });

      // The row of `broken` stops the computation of this SET_DATA before the row of `people`.
      data.people[0].tags.push('b');
      data.broken.push({});
      const failed = reduce(state, setData(data));
      expect(failed.formHealth.status).toBe('errored');

      const repaired = reduce(failed, setWidgetData('broken', []));

      expect(repaired.formHealth.status).toBe('ok');
      expect(propsOf(repaired, 'count[0]')).toEqual(propsWithTwoTags);
    });

    it('evaluates a value that reads $item again after a SET_DATA that the form got while a new definition waited', () => {
      const data = { search: '', people: [{ tags: ['a'] }] };
      const people = repeater('people', [tagCount]);
      const { state, reduce } = start({
        form: [textInput('search'), people],
        data,
        functions: { summary },
      });
      // No derive runs with this health, so the new definition waits.
      const waiting = [
        setHealth({ status: 'errored', code: 10_001, message: 'stopped' }),
        replaceWith({ form: [textInput('search'), textInput('name'), people] }),
      ].reduce(reduce, state);
      expect(waiting.pendingDefinition).toBeDefined();

      data.people[0].tags.push('b');
      const computed = [setData(data), setHealth({ status: 'ok' })].reduce(reduce, waiting);

      expect(computed.formHealth).toEqual({ status: 'ok' });
      expect(computed.pendingDefinition).toBeUndefined();
      expect(instancesByUid(computed.instances).has('name')).toBe(true);
      expect(propsOf(computed, 'count[0]')).toEqual(propsWithTwoTags);
    });
  });

  describe('a text that is evaluated at each computation', () => {
    it('evaluates a text with characters around the {{ }} two times for a key press', () => {
      const { functions, callsOf } = makeCountedFunctions();
      const { state, reduce } = start({
        form: [textInput('search'), list({ text: 'Rows: {{ $fn.same($meta.count) }}' })],
        meta: { count: 2 },
        functions,
      });

      const calls = callsOf(() => {
        keyPress('search', 'a').reduce(reduce, state);
      });

      expect(calls).toBe(2);
    });

    it('evaluates the label of an input two times for a key press', () => {
      const { functions, callsOf } = makeCountedFunctions();
      const { state, reduce } = start({
        form: [textInput('search'), textInput('name', { label: '{{ $fn.same($meta.label) }}' })],
        meta: { label: 'Name' },
        functions,
      });

      const calls = callsOf(() => {
        keyPress('search', 'a').reduce(reduce, state);
      });

      expect(calls).toBe(2);
    });
  });

  describe('an evaluation that throws', () => {
    it('is not kept, and the result of the next evaluation is kept', () => {
      let isBroken = false;
      let calls = 0;
      const { state, reduce } = start({
        form: [textInput('search'), list({ rows: '{{ $fn.risky($meta.rows) }}' })],
        meta: { rows: ['a'] },
        functions: {
          risky: (rows: unknown) => {
            calls += 1;
            if (isBroken) {
              throw new Error('the function failed');
            }
            return rows;
          },
        },
      });

      isBroken = true;
      const failed = reduce(state, setMeta({ rows: ['a', 'b'] }));
      expect(failed.formHealth).toEqual({ status: 'ok' });
      expect(failed.instances.errors).toEqual({
        list: {
          code: 40,
          message: "[40] Failed to evaluate '{{$fn.risky($meta.rows)}}': the function failed",
          field: 'props.rows',
          hasGoodUpdate: true,
        },
      });

      const callsBeforeRepair = calls;
      const stillFailed = keyPress('search', 'a').reduce(reduce, failed);
      expect(stillFailed.formHealth).toEqual({ status: 'ok' });
      expect(stillFailed.instances.errors).toEqual(failed.instances.errors);
      expect(calls).toBeGreaterThan(callsBeforeRepair);

      isBroken = false;
      const repaired = keyPress('search', 'ab').reduce(reduce, stillFailed);
      expect(repaired.formHealth.status).toBe('ok');
      expect(repaired.instances.errors).toEqual({});
      expect(propsOf(repaired, 'list')['rows']).toEqual(['a', 'b']);

      const callsAfterRepair = calls;
      keyPress('search', 'abc').reduce(reduce, repaired);
      expect(calls).toBe(callsAfterRepair);
    });

    it('evaluates an expression that the expression check rejects at each computation', () => {
      const { state, reduce } = start({
        form: [textInput('search'), list({ rows: '{{ $form.tags.pop() }}' })],
        data: { tags: ['a'] },
      });
      expect(state.formHealth).toEqual({ status: 'ok' });
      expect(state.instances.errors).toEqual({
        list: expect.objectContaining({ code: 50, field: 'props.rows', hasGoodUpdate: false }),
      });

      const after = keyPress('search', 'a').reduce(reduce, state);

      expect(after.formHealth).toEqual({ status: 'ok' });
      expect(after.instances.errors).toEqual(state.instances.errors);
    });
  });

  describe('a hidden widget', () => {
    it('evaluates again when it is shown again, also with the same values', () => {
      const { functions, callsOf } = makeCountedFunctions();
      const { state, reduce } = start({
        form: [
          textInput('search'),
          list(
            { rows: '{{ $fn.same($meta.rows) }}' },
            { include: { when: '$form.show === true' } },
          ),
        ],
        data: { show: true },
        meta: { rows: ['a'] },
        functions,
      });
      let hidden = state;
      let shown = state;

      const callsWhileShown = callsOf(() => {
        keyPress('search', 'a').reduce(reduce, state);
      });
      const callsWhileHidden = callsOf(() => {
        hidden = reduce(state, setData({ show: false }));
        hidden = keyPress('search', 'a').reduce(reduce, hidden);
      });
      const callsWhenShownAgain = callsOf(() => {
        shown = reduce(hidden, setData({ show: true }));
      });

      expect(callsWhileShown).toBe(0);
      expect(callsWhileHidden).toBe(0);
      expect(calculatedOf(hidden, 'list')).toBeUndefined();
      expect(callsWhenShownAgain).toBe(1);
      expect(propsOf(shown, 'list')['rows']).toEqual(['a']);
    });

    it('evaluates again when the layout above it is shown again', () => {
      const { functions, callsOf } = makeCountedFunctions();
      const { state, reduce } = start({
        form: [
          {
            uid: 'box',
            kind: 'layout',
            type: 'flex',
            include: { when: '$form.show === true' },
            children: [list({ rows: '{{ $fn.same($meta.rows) }}' })],
          },
        ],
        data: { show: true },
        meta: { rows: ['a'] },
        functions,
      });

      const calls = callsOf(() => {
        const hidden = reduce(state, setData({ show: false }));
        reduce(hidden, setData({ show: true }));
      });

      expect(calls).toBe(1);
    });

    it('deletes the results that a failed computation kept for a widget that has no computed widget', () => {
      const { functions: countedFunctions, callsOf } = makeCountedFunctions();
      const functions = {
        ...countedFunctions,
        /** Throws unless its argument is `true`. */
        doneWhen: (canRun: unknown) => {
          if (canRun !== true) {
            throw new Error('the function failed');
          }
          return 'done';
        },
      };
      // Each computation of the list keeps the result of `rows`, then `text` throws.
      const { state: failed, reduce } = start({
        form: [
          list({ rows: '{{ $fn.same($meta.rows) }}', text: '{{ $fn.doneWhen($form.canRun) }}' }),
        ],
        data: { canRun: false },
        meta: { rows: ['a'] },
        functions,
      });
      const expression = expressionOfProp(failed, 'list', 'rows');
      const keptForRows = keptResultOf(
        sourceOf(failed, 'list'),
        expression,
        expression.reads ?? [],
        { $fn: functions, $form: failed.data, $meta: failed.meta },
        'en-US',
        failed.setLanguageCount,
        0,
      );
      const callsAfterRepair = callsOf(() => {
        reduce(failed, setData({ canRun: true }));
      });

      expect(failed.instances.errors).toEqual({
        list: expect.objectContaining({ code: 40, field: 'props.text', hasGoodUpdate: false }),
      });
      expect(calculatedOf(failed, 'list')).toBeUndefined();
      expect(keptForRows).toBe(NO_KEPT_RESULT);
      // The list has no kept result, so the repair evaluates `rows` again.
      expect(callsAfterRepair).toBe(1);
    });

    it('deletes newly kept results when a later row read fails the whole props pass', () => {
      let rowCanBeRead = true;
      const person = { name: 'Ada' };
      const people = [person];
      Object.defineProperty(people, '0', {
        get() {
          if (!rowCanBeRead) {
            throw new Error('row data unavailable');
          }
          return person;
        },
      });
      const functions = {
        beginPropsPass: (rows: unknown) => {
          rowCanBeRead = false;
          return rows;
        },
      };
      const { state, reduce } = start({
        form: [
          {
            ...list({ rows: '{{ $fn.beginPropsPass($meta.rows) }}' }),
            include: { when: '$form.show === true' },
          },
          repeater('people', [textInput('name', { path: 'people.items.name' })]),
        ],
        meta: { rows: ['a'] },
        functions,
      });

      const failed = reduce(state, setData({ show: true, people }));

      expect(failed.formHealth).toEqual({
        status: 'errored',
        code: 12,
        message: '[12] row data unavailable',
      });
      expect(failed.instances).toBe(state.instances);
      expect(calculatedOf(failed, 'list')).toBeUndefined();
      const expression = expressionOfProp(failed, 'list', 'rows');
      expect(
        keptResultOf(
          sourceOf(failed, 'list'),
          expression,
          expression.reads ?? [],
          { $fn: functions, $form: failed.data, $meta: failed.meta },
          'en-US',
          failed.setLanguageCount,
          0,
        ),
      ).toBe(NO_KEPT_RESULT);
    });

    it('keeps the results of a widget that fails and has a computed widget of before', () => {
      const { functions: countedFunctions, callsOf } = makeCountedFunctions();
      const functions = {
        ...countedFunctions,
        /** Throws unless its argument is `true`. */
        doneWhen: (canRun: unknown) => {
          if (canRun !== true) {
            throw new Error('the function failed');
          }
          return 'done';
        },
      };
      const { state, reduce } = start({
        form: [
          list({ rows: '{{ $fn.same($meta.rows) }}', text: '{{ $fn.doneWhen($form.canRun) }}' }),
        ],
        data: { canRun: true },
        meta: { rows: ['a'] },
        functions,
      });
      let failed = state;

      const calls = callsOf(() => {
        failed = reduce(state, setData({ canRun: false }));
        reduce(failed, setData({ canRun: true }));
      });

      expect(failed.instances.errors).toEqual({
        list: expect.objectContaining({ code: 40, field: 'props.text', hasGoodUpdate: true }),
      });
      // `rows` reads no value that changed, so no computation evaluates it again.
      expect(calls).toBe(0);
    });
  });

  describe('a new definition', () => {
    it('keeps the result of a widget that the new definition does not change', () => {
      const { functions, callsOf } = makeCountedFunctions();
      const kept = list({ rows: '{{ $fn.same($meta.rows) }}' });
      const { state, reduce } = start({
        form: [textInput('search'), kept],
        meta: { rows: ['a'] },
        functions,
      });
      let after = state;

      const calls = callsOf(() => {
        after = reduce(
          state,
          replaceWith({ form: [textInput('search'), textInput('name'), kept] }),
        );
      });

      expect(after.formHealth.status).toBe('ok');
      expect(instancesByUid(after.instances).has('name')).toBe(true);
      expect(calls).toBe(0);
      expect(propsOf(after, 'list')['rows']).toEqual(['a']);
    });

    it('evaluates the new expression of a prop, and keeps its result', () => {
      const { functions, callsOf } = makeCountedFunctions();
      const { state, reduce } = start({
        form: [textInput('search'), list({ rows: '{{ $fn.same($meta.rows) }}' })],
        meta: { rows: ['a'], others: ['b'] },
        functions,
      });
      let after = state;

      const callsForDefinition = callsOf(() => {
        after = reduce(
          state,
          replaceWith({
            form: [textInput('search'), list({ rows: '{{ $fn.same($meta.others) }}' })],
          }),
        );
      });
      const callsForKeyPress = callsOf(() => {
        after = keyPress('search', 'a').reduce(reduce, after);
      });

      expect(callsForDefinition).toBe(1);
      expect(propsOf(after, 'list')['rows']).toEqual(['b']);
      expect(callsForKeyPress).toBe(0);
    });
  });

  describe('two forms that get one definition object', () => {
    it('keep their results apart', () => {
      const formDef = {
        form: [textInput('search'), list({ rows: '{{ $fn.same($meta.rows) }}' })],
      };
      const startForm = (rows: string[]) => {
        const counted = makeCountedFunctions();
        const reduce = reducer({
          validators: validators as ValidatorFn<any>,
          validateOn: 'eager',
          localization: makeTranslator(),
          functions: counted.functions,
        });
        const state = [
          { type: 'INITIALIZE', payload: { formName: 'test-form', formDef } } satisfies Action,
          setMeta({ rows }),
          setData({}),
        ].reduce(reduce, createInitialState('en-US'));
        return { state, reduce, callsOf: counted.callsOf };
      };
      const first = startForm(['a']);
      const second = startForm(['b']);
      let firstAfter = first.state;
      let secondAfter = second.state;

      const callsOfFirst = first.callsOf(() => {
        firstAfter = keyPress('search', 'x').reduce(first.reduce, first.state);
        secondAfter = second.reduce(second.state, setMeta({ rows: ['b', 'c'] }));
      });
      const callsOfSecond = second.callsOf(() => {
        firstAfter = keyPress('search', 'xy').reduce(first.reduce, firstAfter);
        secondAfter = keyPress('search', 'x').reduce(second.reduce, secondAfter);
      });

      expect(callsOfFirst).toBe(0);
      expect(callsOfSecond).toBe(0);
      expect(propsOf(firstAfter, 'list')['rows']).toEqual(['a']);
      expect(propsOf(secondAfter, 'list')['rows']).toEqual(['b', 'c']);
    });
  });

  describe('$errors', () => {
    it('is the same object while no message changes', () => {
      const { state, reduce } = start({
        form: [textInput('name', required), textInput('search'), list({ errors: '{{ $errors }}' })],
      });
      const validated = reduce(state, validateAllAction);

      const after = keyPress('search', 'a').reduce(reduce, validated);

      expect(validated.expressionScopeErrors).toEqual({ name: ['required'] });
      expect(after.expressionScopeErrors === validated.expressionScopeErrors).toBe(true);
      expect(propsOf(after, 'list')['errors'] === validated.expressionScopeErrors).toBe(true);
    });

    it('is another object when a message changes', () => {
      const { state, reduce } = start({
        form: [textInput('name', required), textInput('search'), list({ errors: '{{ $errors }}' })],
      });
      const validated = reduce(state, validateAllAction);

      const after = keyPress('name', 'Ada').reduce(reduce, validated);

      expect(after.expressionScopeErrors).toEqual({});
      expect(propsOf(after, 'list')['errors']).toEqual({});
      expect(validated.expressionScopeErrors).toEqual({ name: ['required'] });
    });

    it('is a new object at each computation when no value that is exactly one {{ }} reads it', () => {
      const { state, reduce } = start({
        form: [
          textInput('name', required),
          textInput('search'),
          list({ content: 'First message: {{ $errors.name }}' }),
        ],
      });
      const validated = reduce(state, validateAllAction);

      const after = keyPress('search', 'a').reduce(reduce, validated);

      expect(validated.expressionScopeErrors).toEqual({ name: ['required'] });
      expect(after.expressionScopeErrors).toEqual({ name: ['required'] });
      expect(after.expressionScopeErrors === validated.expressionScopeErrors).toBe(false);
    });

    it('is the same object while no message changes after a new definition whose value reads it', () => {
      const { state, reduce } = start({
        form: [textInput('name', required), textInput('search'), list({ content: 'Messages' })],
      });
      const validated = reduce(state, validateAllAction);
      const replaced = reduce(
        validated,
        replaceWith({
          form: [
            textInput('name', required),
            textInput('search'),
            list({ errors: '{{ $errors }}' }),
          ],
        }),
      );

      const after = keyPress('search', 'a').reduce(reduce, replaced);

      expect(replaced.expressionScopeErrors).toEqual({ name: ['required'] });
      expect(after.expressionScopeErrors === replaced.expressionScopeErrors).toBe(true);
      expect(propsOf(after, 'list')['errors'] === replaced.expressionScopeErrors).toBe(true);
    });

    it('starts as an object with no message', () => {
      expect(createInitialState('en-US').expressionScopeErrors).toEqual({});
    });

    it('is another object when a new definition gives the same messages another order', () => {
      const summary = list({ first: '{{ $fn.firstKey($errors) }}' });
      const { state, reduce } = start({
        form: [textInput('a', required), textInput('b', required), summary],
        functions: { firstKey: (value: object) => Object.keys(value)[0] },
      });
      const validated = reduce(state, validateAllAction);
      expect(propsOf(validated, 'list')['first']).toBe('a');

      const replaced = [
        replaceWith({ form: [textInput('b', required), textInput('a', required), summary] }),
        validateAllAction,
      ].reduce(reduce, validated);

      expect(Object.keys(replaced.validations)).toEqual(['b', 'a']);
      expect(Object.keys(replaced.expressionScopeErrors)).toEqual(['b', 'a']);
      expect(propsOf(replaced, 'list')['first']).toBe('b');
    });

    it('is another object when a message changes at a path below a path that has a message', () => {
      // The message of `a.b` is the key `b` of the list of the messages of `a`.
      const { state, reduce } = start({
        form: [
          textInput('a', { validator: { fails: 'wrong' } }),
          textInput('a.b', required),
          list({ below: '{{ $errors.a?.b }}', text: 'Below: {{ $errors.a?.b }}' }),
        ],
        data: { a: { b: 'x' } },
      });
      const validated = reduce(state, validateAllAction);
      expect(propsOf(validated, 'list')).toEqual({ text: 'Below: ' });

      const withMessageBelow = keyPress('a.b', '').reduce(reduce, validated);
      const withoutMessageBelow = keyPress('a.b', 'y').reduce(reduce, withMessageBelow);

      expect(propsOf(withMessageBelow, 'list')).toEqual({
        below: ['required'],
        text: 'Below: required',
      });
      expect(propsOf(withoutMessageBelow, 'list')).toEqual({ text: 'Below: ' });
    });
  });

  describe('$log', () => {
    it('prints only when the expression is evaluated', () => {
      const log = vi.spyOn(console, 'log').mockImplementation(() => undefined);
      const { state, reduce } = start({
        form: [textInput('search'), list({ rows: '{{ $log($meta.rows) }}' })],
        meta: { rows: ['a'] },
      });
      const printsAfterStart = log.mock.calls.length;

      const afterKeyPress = keyPress('search', 'a').reduce(reduce, state);
      const printsAfterKeyPress = log.mock.calls.length;
      reduce(afterKeyPress, setMeta({ rows: ['a', 'b'] }));

      expect(printsAfterStart).toBeGreaterThan(0);
      expect(printsAfterKeyPress).toBe(printsAfterStart);
      expect(log.mock.calls.length).toBe(printsAfterStart + 1);
      expect(log).toHaveBeenLastCalledWith(['a', 'b']);
    });
  });

  describe('a language change', () => {
    it('evaluates again, so a host function that reads the language gives the new text', () => {
      const translator = makeTranslator();
      let calls = 0;
      const { state, reduce } = start({
        form: [textInput('search'), list({ text: '{{ $fn.greet($form.name) }}' })],
        data: { name: 'Ada' },
        translator,
        functions: {
          greet: (name: string) => {
            calls += 1;
            return translator.lang === 'es-ES' ? `Hola ${name}` : `Hello ${name}`;
          },
        },
      });
      expect(propsOf(state, 'list')['text']).toBe('Hello Ada');

      translator.setLang('es-ES');
      const spanish = reduce(state, setLanguage('es-ES'));
      const callsAfterChange = calls;
      const afterKeyPress = reduce(spanish, {
        type: 'ATTEMPT_VALIDATION',
        payload: { reason: 'change', path: 'search', uid: 'search' },
      });

      expect(propsOf(spanish, 'list')['text']).toBe('Hola Ada');
      expect(propsOf(afterKeyPress, 'list')['text']).toBe('Hola Ada');
      expect(calls).toBe(callsAfterChange);
    });

    it('uses no result of the language of before for a widget that failed in the language change', () => {
      const translator = makeTranslator();
      let isBroken = false;
      const { state, reduce } = start({
        form: [textInput('search'), list({ text: '{{ $fn.greet($meta.name) }}' })],
        meta: { name: 'Ada' },
        translator,
        functions: {
          greet: (name: string) => {
            if (isBroken) {
              throw new Error('the function failed');
            }
            return translator.lang === 'es-ES' ? `Hola ${name}` : `Hello ${name}`;
          },
        },
      });
      expect(propsOf(state, 'list')['text']).toBe('Hello Ada');

      // The list fails in the language change, so it keeps its text of the language before.
      translator.setLang('es-ES');
      isBroken = true;
      const failed = reduce(state, setLanguage('es-ES'));
      expect(failed.instances.errors).toEqual({
        list: expect.objectContaining({ code: 40, field: 'props.text', hasGoodUpdate: true }),
      });
      expect(propsOf(failed, 'list')['text']).toBe('Hello Ada');

      isBroken = false;
      const repaired = keyPress('search', 'a').reduce(reduce, failed);

      expect(repaired.instances.errors).toEqual({});
      expect(propsOf(repaired, 'list')['text']).toBe('Hola Ada');
    });

    it('evaluates again when the translator has another language and the form got no language change', () => {
      const translator = makeTranslator();
      let calls = 0;
      const { state, reduce } = start({
        form: [textInput('search'), list({ text: '{{ $fn.greet($meta.name) }}' })],
        meta: { name: 'Ada' },
        translator,
        functions: {
          greet: (name: string) => {
            calls += 1;
            return translator.lang === 'es-ES' ? `Hola ${name}` : `Hello ${name}`;
          },
        },
      });
      expect(propsOf(state, 'list')['text']).toBe('Hello Ada');
      const callsAfterStart = calls;

      // A binding that subscribes to the translator after this change sends no SET_LANGUAGE.
      translator.setLang('es-ES');
      const afterFirstKeyPress = keyPress('search', 'a').reduce(reduce, state);
      const callsAfterFirstKeyPress = calls;
      const afterSecondKeyPress = keyPress('search', 'ab').reduce(reduce, afterFirstKeyPress);

      expect(propsOf(afterFirstKeyPress, 'list')['text']).toBe('Hola Ada');
      expect(callsAfterFirstKeyPress - callsAfterStart).toBe(1);
      expect(propsOf(afterSecondKeyPress, 'list')['text']).toBe('Hola Ada');
      expect(calls).toBe(callsAfterFirstKeyPress);
    });

    it('evaluates again also when the action has the language of before', () => {
      const { functions, callsOf } = makeCountedFunctions();
      const { state, reduce } = start({
        form: [list({ rows: '{{ $fn.copy($meta.rows) }}' })],
        meta: { rows: ['a'] },
        functions,
      });
      let after = state;

      const calls = callsOf(() => {
        after = reduce(state, setLanguage('en-US'));
      });

      expect(calls).toBe(1);
      // The new list is equal to the list of before, so the widget keeps its object.
      expect(calculatedOf(after, 'list') === calculatedOf(state, 'list')).toBe(true);
    });

    // The app of these tests has a language and a version of its loaded texts. It tells the form
    // of a change of one of them with a language notification. The translator of these tests
    // has the language `en-US` before and after each notification.
    describe.each([
      [
        'the language that the form has already, after the app loaded new texts',
        {
          appAfter: { lang: 'en-US', version: 2 },
          textAfter: 'Hello Ada v2',
          vipTextAfter: 'Hello VIP Ada v2',
        },
      ],
      [
        // A copy of a translator that the app made with a spread keeps its first language.
        'another language, from a translator whose lang stays the language of before',
        {
          appAfter: { lang: 'es-ES', version: 1 },
          textAfter: 'Hola Ada v1',
          vipTextAfter: 'Hola VIP Ada v1',
        },
      ],
    ])('a notification of %s', (_notification, { appAfter, textAfter, vipTextAfter }) => {
      /** A host function that gives a text for the language and the loaded texts of the app. */
      const makeGreet =
        (app: { lang: string; version: number }) => (name: string, isVip: boolean) => {
          const greeting = app.lang === 'es-ES' ? 'Hola' : 'Hello';
          const vipMark = isVip ? ' VIP' : '';
          return `${greeting}${vipMark} ${name} v${app.version}`;
        };

      it('evaluates the value of a state that was not active at the notification again', () => {
        const app = { lang: 'en-US', version: 1 };
        const { state, reduce } = start({
          states: { vip: '$form.vip === true' },
          form: [
            list({
              text: '{{ $fn.greet($meta.name, false) }}',
              'text.vip': '{{ $fn.greet($meta.name, true) }}',
            }),
          ],
          meta: { name: 'Ada' },
          functions: { greet: makeGreet(app) },
        });
        // The form keeps a result for the value of the state `vip`. Then the state is not active.
        const vip = reduce(state, setData({ vip: true }));
        const notVip = reduce(vip, setData({ vip: false }));

        app.lang = appAfter.lang;
        app.version = appAfter.version;
        const notified = reduce(notVip, setLanguage(appAfter.lang));
        const vipAgain = reduce(notified, setData({ vip: true }));

        expect(propsOf(vip, 'list')['text']).toBe('Hello VIP Ada v1');
        expect(propsOf(notified, 'list')['text']).toBe(textAfter);
        expect(propsOf(vipAgain, 'list')['text']).toBe(vipTextAfter);
      });

      it('evaluates a widget that threw at the notification again', () => {
        const app = { lang: 'en-US', version: 1 };
        const greet = makeGreet(app);
        let isBroken = false;
        const { state, reduce } = start({
          form: [textInput('search'), list({ text: '{{ $fn.greet($meta.name, false) }}' })],
          meta: { name: 'Ada' },
          functions: {
            greet: (name: string, isVip: boolean) => {
              if (isBroken) {
                throw new Error('the function failed');
              }
              return greet(name, isVip);
            },
          },
        });
        expect(propsOf(state, 'list')['text']).toBe('Hello Ada v1');

        // The list fails at the notification, so it keeps its text of before.
        app.lang = appAfter.lang;
        app.version = appAfter.version;
        isBroken = true;
        const failed = reduce(state, setLanguage(appAfter.lang));
        expect(failed.instances.errors).toEqual({
          list: expect.objectContaining({ code: 40, field: 'props.text', hasGoodUpdate: true }),
        });
        expect(propsOf(failed, 'list')['text']).toBe('Hello Ada v1');

        isBroken = false;
        const repaired = keyPress('search', 'a').reduce(reduce, failed);

        expect(repaired.instances.errors).toEqual({});
        expect(propsOf(repaired, 'list')['text']).toBe(textAfter);
      });
    });

    it('evaluates one time for a notification, and not again for the key press after it', () => {
      const { functions, callsOf } = makeCountedFunctions();
      const { state, reduce } = start({
        form: [textInput('search'), list({ rows: '{{ $fn.copy($meta.rows) }}' })],
        meta: { rows: ['a'] },
        functions,
      });
      let after = state;

      const callsForNotification = callsOf(() => {
        after = reduce(state, setLanguage('en-US'));
      });
      const callsForKeyPress = callsOf(() => {
        after = keyPress('search', 'a').reduce(reduce, after);
      });

      expect(callsForNotification).toBe(1);
      expect(callsForKeyPress).toBe(0);
      expect(after.setLanguageCount).toBe(1);
    });
  });
});
