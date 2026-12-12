import { type StandardSchemaV1 } from '@standard-schema/spec';
import { describe, expect, it } from 'vitest';
import { type ValidatorFn } from '../form-validator';
import { type FormWidget } from '../form-widget';
import { type I18nParams, type I18nTranslator, type TranslationKey } from '../i18n';
import { instancesByUid } from '../instances/instances-by-uid';
import { type ExpressionFunctions } from '../shared';
import { type ExpressionPolicy } from '../utils/check-expression';
import { type Action } from './actions';
import { createInitialState, type DerivedWidget, type State } from './model';
import { reducer } from './reducer';

/**
 * What a text with `{{ }}` gives to a computed widget, checked through the reducer. A value that
 * is exactly one `{{ }}` keeps the type of its result. Every other text with `{{ }}` gives a
 * text.
 *
 * Run: npx vitest run --config libs/core/vite.config.ts src/lib/store/reducer.template-results.spec.ts
 */

// -----------------------------------------------------------------------------
// Test helpers
// -----------------------------------------------------------------------------

/** Only `required` is supported: an empty value gives the message `required`. */
const validators: ValidatorFn<{ required?: boolean }> = (validator): StandardSchemaV1 => ({
  '~standard': {
    version: 1,
    vendor: 'reducer-spec',
    validate: (value: unknown) => {
      const isEmpty = value === undefined || value === null || value === '';
      if (validator?.required && isEmpty) {
        return { issues: [{ message: 'required' }] };
      }
      return { value };
    },
  },
});

/** Gives `t(<key>)` for every key, so a translated value differs from its config. */
const translator: I18nTranslator = {
  get lang() {
    return 'en-US';
  },
  translate: (key: TranslationKey, _params?: I18nParams): string => `t(${key})`,
  subscribe: () => () => undefined,
};

type Scenario = {
  /** The widgets of the form. */
  form: Record<string, unknown>[];
  states?: Record<string, string>;
  data?: Record<string, unknown>;
  meta?: Record<string, unknown>;
  functions?: ExpressionFunctions;
  expressionPolicy?: ExpressionPolicy;
  metaScopeRoots?: readonly string[];
};

const setData = (data: Record<string, unknown>): Action => ({
  type: 'SET_DATA',
  payload: { data },
});

const setMeta = (meta: Record<string, unknown>): Action => ({
  type: 'SET_META',
  payload: { meta },
});

const overrideProp = (uid: string, prop: string, value: unknown): Action => ({
  type: 'OVERRIDE_WIDGET_PROP',
  payload: { uid, prop, value },
});

const validateAllAction: Action = { type: 'VALIDATE_ALL' };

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
  expressionPolicy,
  metaScopeRoots,
}: Scenario) => {
  const reduce = reducer({
    validators: validators as ValidatorFn<any>,
    validateOn: 'eager',
    localization: translator,
    functions,
    expressionPolicy,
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

/** The computed widget of a uid as a record, to read a field of its kind such as `label`. */
const fieldsOf = (state: State, uid: string): Record<string, unknown> =>
  calculatedOf(state, uid).current as unknown as Record<string, unknown>;

/** A display widget with the uid `list` and these props. */
const list = (props: Record<string, unknown>) => ({
  kind: 'display',
  uid: 'list',
  type: 'table',
  props,
});

/** A repeater whose row layout has the uid `<uid>-template`. */
const repeater = (uid: string, path: string, children: unknown[]) => ({
  kind: 'input',
  uid,
  type: 'repeater',
  path,
  props: {
    template: { kind: 'layout', uid: `${uid}-template`, type: 'flex', children },
  },
});

/** The source of a list of `count` zeros. */
const zeros = (count: number): string => `[${Array.from({ length: count }, () => 0).join(',')}]`;

/**
 * A list in a list, `depth` times. With the default `innermost`, it reads no data and its text
 * has 2^depth - 1 commas.
 *
 * @param innermost - The source of the value that the last list holds two times.
 */
const listThatDoubles = (depth: number, innermost = '[]'): string =>
  `${zeros(depth)}.reduce((acc, row) => [acc, acc], ${innermost})`;

/**
 * A text of 2^depth characters. With the default `firstCharacter`, it reads no data.
 *
 * @param firstCharacter - The source of the character that the text repeats.
 */
const textThatDoubles = (depth: number, firstCharacter = "'x'"): string =>
  `${zeros(depth)}.reduce((acc, row) => acc + acc, ${firstCharacter})`;

// -----------------------------------------------------------------------------
// Tests
// -----------------------------------------------------------------------------

describe('reducer: the result of a template', () => {
  describe('a prop that is exactly one template', () => {
    it('keeps the type of the result', () => {
      const { state } = start({
        form: [
          list({
            rows: '{{ $form.items }}',
            count: '{{ $form.items.length }}',
            compact: '{{$form.items.length}}',
            empty: '{{ $form.items.length === 0 }}',
            missing: '{{ $form.missing }}',
            nothing: '{{ null }}',
            fields: '{{ $form.fields ?? {} }}',
            first: '{{ ({ id: $form.items[0].id }) }}',
          }),
        ],
        data: { items: [{ id: 'a' }, { id: 'b' }] },
      });

      const props = propsOf(state, 'list');
      // The list of the data, the same object.
      expect(props['rows']).toBe(state.data['items']);
      expect(props['count']).toBe(2);
      expect(props['compact']).toBe(2);
      expect(props['empty']).toBe(false);
      expect(props['missing']).toBeUndefined();
      expect(props['nothing']).toBeNull();
      expect(props['fields']).toEqual({});
      expect(props['first']).toEqual({ id: 'a' });
      expect(state.formHealth).toEqual({ status: 'ok' });
    });

    it('gives a text for a template with a text, a space or a second template around it', () => {
      const { state } = start({
        form: [
          list({
            caption: 'Rows: {{ $form.items.length }}',
            spaceBefore: ' {{ $form.items.length }}',
            spaceAfter: '{{ $form.items.length }} ',
            two: '{{ $form.items.length }}{{ $form.items.length }}',
            braceAfter: '{{ $form.items.length }}}',
            missing: 'a{{ $form.missing }}b',
            nothing: 'a{{ null }}b',
            listInText: 'Ids: {{ $form.ids }}',
          }),
        ],
        data: { items: [{ id: 'a' }, { id: 'b' }], ids: ['a', 'b'] },
      });

      expect(propsOf(state, 'list')).toEqual({
        caption: 'Rows: 2',
        spaceBefore: ' 2',
        spaceAfter: '2 ',
        two: '22',
        braceAfter: '2}',
        missing: 'ab',
        nothing: 'ab',
        listInText: 'Ids: a,b',
      });
    });

    it('ends a template at the first }}, so an expression can hold one closing brace', () => {
      const { state } = start({
        form: [
          list({
            total: 'Total: {{ ({ n: $form.n }).n }}',
            typed: '{{ ({ n: $form.n }).n }}',
            nested: '{{ { a: { b: $form.n } } }}',
          }),
        ],
        data: { n: 3 },
      });

      expect(propsOf(state, 'list')).toEqual({
        total: 'Total: 3',
        typed: 3,
        nested: { a: { b: 3 } },
      });
    });

    it('reports an object in an object without a space between the two closing braces', () => {
      const { state } = start({ form: [list({ nested: '{{ {a: {b: 1}} }}' })] });

      // The template ends at the first `}}`, so its expression is `{a: {b: 1`.
      expect(state.formHealth).toEqual({ status: 'ok' });
      expect(state.instances.errors).toEqual({
        list: {
          code: 40,
          message: expect.stringContaining("Failed to evaluate '{{{a: {b: 1}}'"),
          field: 'props.nested',
          hasGoodUpdate: false,
        },
      });
    });

    it('reports an object without a space between its closing brace and the end of the template', () => {
      const { state } = start({ form: [list({ plain: '{{ {a: 1}}}' })] });

      // The template ends at the first `}}`, so its expression is `{a: 1`.
      expect(state.formHealth).toEqual({ status: 'ok' });
      expect(state.instances.errors).toEqual({
        list: {
          code: 40,
          message: expect.stringContaining("Failed to evaluate '{{{a: 1}}'"),
          field: 'props.plain',
          hasGoodUpdate: false,
        },
      });
    });

    it('gives undefined for a template with no expression', () => {
      const { state } = start({ form: [list({ none: '{{}}', spaces: '{{   }}' })] });

      expect(propsOf(state, 'list')['none']).toBeUndefined();
      expect(propsOf(state, 'list')['spaces']).toBeUndefined();
      expect(state.formHealth).toEqual({ status: 'ok' });
    });

    it('gives the value of the active state, each one with the type of its own result', () => {
      const form = [
        list({ rows: '{{ $form.all }}', 'rows.vip': '{{ $form.best }}', 'rows.none': 'No rows' }),
      ];
      const states = { vip: '$form.mode === "vip"', none: '$form.mode === "none"' };
      const data = { all: [1, 2, 3], best: [3] };
      const { state, reduce } = start({ form, states, data: { ...data, mode: 'all' } });

      expect(propsOf(state, 'list')['rows']).toBe(state.data['all']);

      const vip = reduce(state, setData({ ...data, mode: 'vip' }));
      expect(propsOf(vip, 'list')['rows']).toBe(vip.data['best']);

      const none = reduce(vip, setData({ ...data, mode: 'none' }));
      expect(propsOf(none, 'list')['rows']).toBe('No rows');
    });
  });

  describe('the fields of a widget', () => {
    it('gives a validator that is one template the object of its result, and validates with it', () => {
      const amount = {
        kind: 'input',
        uid: 'amount',
        type: 'textinput',
        path: 'amount',
        validator: '{{ $form.isRequired ? { required: true } : null }}',
      };
      const { state, reduce } = start({ form: [amount], data: { isRequired: true } });

      expect(fieldsOf(state, 'amount')['validator']).toEqual({ required: true });
      expect(reduce(state, validateAllAction).validations['amount']).toEqual(['required']);

      const optional = reduce(state, setData({ isRequired: false }));
      expect(fieldsOf(optional, 'amount')['validator']).toBeNull();
      expect(reduce(optional, validateAllAction).validations['amount']).toBeNull();
    });

    it.each([
      ['a number', 5, '5'],
      ['zero', 0, '0'],
      ['false', false, 'false'],
      ['null', null, ''],
      ['undefined', undefined, ''],
      ['a list', ['a', 'b'], 'a,b'],
    ])('gives a text for a label that is one template with %s', (_case, count, text) => {
      const amount = {
        kind: 'input',
        uid: 'amount',
        type: 'textinput',
        path: 'amount',
        label: '{{ $form.count }}',
      };
      const save = { kind: 'action', uid: 'save', type: 'button', label: '{{ $form.count }}' };

      const { state } = start({ form: [amount, save], data: { count } });

      expect(fieldsOf(state, 'amount')['label']).toBe(text);
      expect(fieldsOf(state, 'save')['label']).toBe(text);
    });

    it('keeps a default value and a text inside a list of a prop as the definition has them', () => {
      const name = {
        kind: 'input',
        uid: 'name',
        type: 'textinput',
        path: 'name',
        defaultValue: '{{ $form.other }}',
        props: { sections: [{ label: '{{ $form.other }}' }] },
      };

      const { state } = start({ form: [name], data: { other: 5 } });

      expect(state.data['name']).toBe('{{ $form.other }}');
      expect(propsOf(state, 'name')['sections']).toEqual([{ label: '{{ $form.other }}' }]);
    });
  });

  describe('the scope values', () => {
    it('reads every scope value of the form, also a key of meta with a name of its own', () => {
      const name = {
        kind: 'input',
        uid: 'name',
        type: 'textinput',
        path: 'name',
        validator: { required: true },
      };
      const values =
        '{{ [$sources.list.length, $meta.page, $formIsInvalid, $errors.name, $fn.double(2)] }}';
      const { state, reduce } = start({
        form: [name, list({ values })],
        meta: { sources: { list: [1, 2] }, page: 'p1' },
        functions: { double: (value: number) => value * 2 },
        metaScopeRoots: ['sources'],
      });

      const validated = reduce(state, validateAllAction);

      expect(propsOf(validated, 'list')['values']).toEqual([2, 'p1', true, ['required'], 4]);
    });

    it('gives each row of a repeater the result for its own item and index', () => {
      const tags = {
        kind: 'display',
        uid: 'tags',
        type: 'table',
        props: { rows: '{{ $item.tags }}', position: '{{ $index }}' },
      };
      const { state } = start({
        form: [repeater('people', 'people', [tags])],
        data: { people: [{ tags: ['a'] }, { tags: ['b', 'c'] }] },
      });

      const people = state.data['people'] as { tags: string[] }[];
      expect(propsOf(state, 'tags[0]')).toEqual({ rows: ['a'], position: 0 });
      expect(propsOf(state, 'tags[0]')['rows']).toBe(people[0].tags);
      expect(propsOf(state, 'tags[1]')).toEqual({ rows: ['b', 'c'], position: 1 });
      expect(propsOf(state, 'tags[1]')['rows']).toBe(people[1].tags);
    });
  });

  describe('a typed result is data', () => {
    it('does not translate a translation config inside the result, and translates one of the definition', () => {
      const options = [{ key: 'a' }];
      const single = { key: 'b' };
      const { state } = start({
        form: [
          list({
            options: '{{ $meta.options }}',
            single: '{{ $meta.single }}',
            fixedOptions: [{ key: 'a' }],
            fixedSingle: { key: 'b' },
          }),
        ],
        meta: { options, single },
      });

      const props = propsOf(state, 'list');
      expect(props['options']).toBe(options);
      expect(props['single']).toBe(single);
      expect(props['fixedOptions']).toEqual(['t(a)']);
      expect(props['fixedSingle']).toBe('t(b)');
    });

    it('gives a date and a function as they are', () => {
      const createdAt = new Date(0);
      const double = (value: number) => value * 2;
      const { state } = start({
        form: [
          list({
            createdAt: '{{ $meta.createdAt }}',
            format: '{{ $fn.double }}',
            triple: '{{ value => value * 3 }}',
          }),
        ],
        meta: { createdAt },
        functions: { double },
        expressionPolicy: 'strict',
      });

      const props = propsOf(state, 'list');
      expect(props['createdAt']).toBe(createdAt);
      expect(props['format']).toBe(double);
      expect((props['triple'] as (value: number) => number)(4)).toBe(12);
    });
  });

  describe('a template that fails', () => {
    it.each([
      ['an evaluation that throws', '{{ $form.a.b.c }}', '$form.a.b.c'],
      ['an expression that does not parse', '{{ $form..x }}', '$form..x'],
    ])('reports %s with code 40 and the expression', (_case, template, expression) => {
      const { state } = start({ form: [list({ rows: template })] });

      expect(state.formHealth).toEqual({ status: 'ok' });
      expect(state.instances.errors).toEqual({
        list: {
          code: 40,
          message: expect.stringContaining(`[40] Failed to evaluate '{{${expression}}}': `),
          field: 'props.rows',
          hasGoodUpdate: false,
        },
      });
    });

    it('reports an expression that writes into the data with code 50', () => {
      const { state } = start({
        form: [list({ rows: '{{ $form.items.push(1) }}' })],
        data: { items: [] },
      });

      expect(state.formHealth).toEqual({ status: 'ok' });
      expect(state.instances.errors).toEqual({
        list: expect.objectContaining({ code: 50, field: 'props.rows', hasGoodUpdate: false }),
      });
      expect(state.data['items']).toEqual([]);
    });

    it('computes the form again when the data lets the expression run', () => {
      const { state, reduce } = start({ form: [list({ rows: '{{ $form.a.b }}' })] });
      expect(state.formHealth).toEqual({ status: 'ok' });
      expect(state.instances.errors).toEqual({
        list: {
          code: 40,
          message:
            "[40] Failed to evaluate '{{$form.a.b}}': Cannot read properties of undefined (reading 'b')",
          field: 'props.rows',
          hasGoodUpdate: false,
        },
      });

      const next = reduce(state, setData({ a: { b: [1] } }));

      expect(next.formHealth).toEqual({ status: 'ok' });
      expect(next.instances.errors).toEqual({});
      expect(propsOf(next, 'list')['rows']).toEqual([1]);
    });
  });

  describe('an override of the prop', () => {
    it('replaces the typed result, and the result is back when the override is removed', () => {
      const { state, reduce } = start({
        form: [list({ rows: '{{ $form.items }}' })],
        data: { items: [1, 2] },
      });

      const overridden = reduce(state, overrideProp('list', 'rows', []));
      expect(propsOf(overridden, 'list')['rows']).toEqual([]);

      const removed = reduce(overridden, overrideProp('list', 'rows', undefined));
      expect(propsOf(removed, 'list')['rows']).toBe(removed.data['items']);
    });

    it('still reports the error of the template under the override', () => {
      const { state, reduce } = start({
        form: [list({ count: '{{ $form.items.length }}' })],
        data: { items: [1, 2] },
      });
      const overridden = reduce(state, overrideProp('list', 'count', 7));
      expect(propsOf(overridden, 'list')['count']).toBe(7);

      const failed = reduce(overridden, setData({}));

      expect(failed.formHealth).toEqual({ status: 'ok' });
      expect(failed.instances.errors).toEqual({
        list: {
          code: 40,
          message:
            "[40] Failed to evaluate '{{$form.items.length}}': Cannot read properties of undefined (reading 'length')",
          field: 'props.count',
          hasGoodUpdate: true,
        },
      });
    });
  });

  describe('the computed widget between two derives', () => {
    it('keeps the computed widget when the result is the same object', () => {
      const items = [{ id: 'a' }];
      const { state, reduce } = start({
        form: [list({ rows: '{{ $form.items }}' })],
        data: { items, other: 1 },
      });

      const next = reduce(state, setData({ items, other: 2 }));

      expect(next.data).not.toBe(state.data);
      expect(calculatedOf(next, 'list')).toBe(calculatedOf(state, 'list'));
    });

    it('keeps the list of before when a new list has the same content', () => {
      const { state, reduce } = start({
        form: [list({ rows: '{{ $form.items.filter(item => item.done) }}' })],
        data: {
          items: [
            { id: 'a', done: true },
            { id: 'b', done: false },
          ],
          other: 1,
        },
      });
      const rowsBefore = propsOf(state, 'list')['rows'];

      const next = reduce(
        state,
        setData({
          items: [
            { id: 'a', done: true },
            { id: 'b', done: false },
          ],
          other: 2,
        }),
      );

      expect(rowsBefore).toEqual([{ id: 'a', done: true }]);
      expect(propsOf(next, 'list')['rows']).toBe(rowsBefore);
      expect(calculatedOf(next, 'list')).toBe(calculatedOf(state, 'list'));
    });

    it('keeps the computed widget when the result is NaN again', () => {
      const { state, reduce } = start({
        form: [list({ max: '{{ $form.limit * 2 }}' })],
        data: { other: 1 },
      });

      const next = reduce(state, setData({ other: 2 }));

      expect(propsOf(state, 'list')['max']).toBeNaN();
      expect(propsOf(next, 'list')['max']).toBeNaN();
      expect(calculatedOf(next, 'list')).toBe(calculatedOf(state, 'list'));
    });

    it('gives a new computed widget when the content of the result changes', () => {
      const { state, reduce } = start({
        form: [list({ rows: '{{ $form.items.filter(item => item.done) }}' })],
        data: { items: [{ id: 'a', done: true }] },
      });

      const next = reduce(state, setData({ items: [{ id: 'a', done: false }] }));

      expect(propsOf(next, 'list')['rows']).toEqual([]);
      expect(calculatedOf(next, 'list')).not.toBe(calculatedOf(state, 'list'));
    });

    it('gives the new list after the data fills an empty place of the list', () => {
      const setWidgetData = (path: string, data: unknown): Action => ({
        type: 'SET_WIDGET_DATA',
        payload: { path, data },
      });
      const { state, reduce } = start({ form: [list({ rows: '{{ $form.items }}' })] });
      const withEmptyPlace = reduce(state, setWidgetData('items.1', 1));

      const next = reduce(withEmptyPlace, setWidgetData('items.0', 5));

      expect(0 in (propsOf(withEmptyPlace, 'list')['rows'] as unknown[])).toBe(false);
      expect(propsOf(next, 'list')['rows']).toEqual([5, 1]);
      expect(propsOf(next, 'list')['rows']).toBe(next.data['items']);
    });

    it('gives the new validator after a validator object with an own key __proto__', () => {
      const amount = {
        kind: 'input',
        uid: 'amount',
        type: 'textinput',
        path: 'amount',
        label: 'Amount',
        validator: '{{ $form.rules }}',
      };
      // `JSON.parse` writes `__proto__` as an own key, so the object has one key.
      const { state, reduce } = start({
        form: [amount],
        data: { rules: JSON.parse('{"__proto__": {}}') },
      });

      const next = reduce(reduce(state, setData({ rules: { required: true } })), validateAllAction);

      expect(fieldsOf(next, 'amount')['validator']).toEqual({ required: true });
      expect(next.validations['amount']).toEqual(['required']);
    });

    it('compares a result that holds the same list many times in a bounded time', () => {
      // Each derive builds a new list of 28 levels. Each level holds the level below two times,
      // so a comparison of every pair of lists would compare 2^28 pairs. The expression reads
      // `$form`, so the second derive evaluates it again.
      const { state, reduce } = start({
        form: [list({ rows: `{{ ${listThatDoubles(28, '[$form.none]')} }}` })],
        data: { other: 1 },
        expressionPolicy: 'strict',
      });

      const next = reduce(state, setData({ other: 2 }));

      expect(next.formHealth).toEqual({ status: 'ok' });
      expect(propsOf(next, 'list')['rows']).toHaveLength(2);
    });

    it('stops the comparison of a result that holds one long text at many places', () => {
      // Each derive builds a new list of 18 levels and a new text of 2^20 characters. The 2^18
      // places of the list hold the text, so a comparison of every pair of texts would read
      // 2^38 characters. The expression reads `$form`, so the second derive evaluates it again.
      const longText = textThatDoubles(20, '$form.character');
      const { state, reduce } = start({
        form: [list({ rows: `{{ ${listThatDoubles(18, longText)} }}` })],
        data: { character: 'x', other: 1 },
        expressionPolicy: 'strict',
      });

      const next = reduce(state, setData({ character: 'x', other: 2 }));

      expect(next.formHealth).toEqual({ status: 'ok' });
      // Two results whose comparison stops count as changed. `not.toBe` would compare every
      // place of the two widgets for its message.
      const isSameWidget = calculatedOf(next, 'list') === calculatedOf(state, 'list');
      expect(isSameWidget).toBe(false);
    });

    it('gives a new computed widget for a new result that holds itself, which cannot be compared', () => {
      const node = (): Record<string, unknown> => {
        const parent: Record<string, unknown> = { name: 'parent' };
        parent['children'] = [{ name: 'child', parent }];
        return parent;
      };
      // The expression reads `$form`, so the second derive evaluates it again.
      const { state, reduce } = start({
        form: [list({ node: '{{ $fn.node($form.other) }}' })],
        data: { other: 1 },
        functions: { node },
      });

      const next = reduce(state, setData({ other: 2 }));

      expect(next.formHealth).toEqual({ status: 'ok' });
      expect(propsOf(next, 'list')['node']).toMatchObject({ name: 'parent' });
      expect(propsOf(next, 'list')['node']).not.toBe(propsOf(state, 'list')['node']);
      expect(calculatedOf(next, 'list')).not.toBe(calculatedOf(state, 'list'));
    });

    it('compares the validator of a template in a bounded time after a new definition', () => {
      // The validator holds a list of 28 levels. The new label gives the widget a new source, so
      // the derive of the new definition builds the list again.
      const amount = (label: string) => ({
        kind: 'input',
        uid: 'amount',
        type: 'textinput',
        path: 'amount',
        label,
        validator: `{{ ({ required: true, deep: ${listThatDoubles(28)} }) }}`,
      });
      const { state, reduce } = start({ form: [amount('Amount')], expressionPolicy: 'strict' });
      const validated = reduce(state, validateAllAction);

      const next = reduce(validated, {
        type: 'REPLACE_DEFINITION',
        payload: { formDef: { form: [amount('Total')] } },
      });

      expect(next.formHealth).toEqual({ status: 'ok' });
      expect(fieldsOf(next, 'amount')['label']).toBe('Total');
      expect(next.validations['amount']).toEqual(['required']);
    });
  });

  describe('the text of a result and the run limits', () => {
    it('stops a text that doubles with each item with code 50 and the strict policy', () => {
      // JavaScript needs about 35 seconds to write the text of this list.
      const heading = {
        kind: 'display',
        uid: 'title',
        type: 'heading',
        props: { text: `Rows: {{ ${listThatDoubles(28)} }}` },
      };

      const { state } = start({ form: [heading], expressionPolicy: 'strict' });

      expect(state.formHealth).toEqual({ status: 'ok' });
      expect(state.instances.errors).toEqual({
        title: {
          code: 50,
          message: expect.stringContaining('[EXPRESSION_TOO_MANY_STEPS]'),
          field: 'props.text',
          hasGoodUpdate: false,
        },
      });
    });

    it('writes the text of a list within the limits with the strict policy', () => {
      const rows = Array.from({ length: 100 }, (_unused, index) => index);
      const heading = {
        kind: 'display',
        uid: 'title',
        type: 'heading',
        props: { text: 'Rows: {{ $form.rows }}' },
      };

      const { state } = start({ form: [heading], data: { rows }, expressionPolicy: 'strict' });

      expect(propsOf(state, 'title')['text']).toBe(`Rows: ${rows.join(',')}`);
      expect(state.formHealth).toEqual({ status: 'ok' });
    });

    it('gives a list that is the whole value to the widget with no text and no count of a text', () => {
      const heading = {
        kind: 'display',
        uid: 'title',
        type: 'heading',
        props: { text: `{{ ${listThatDoubles(28)} }}` },
      };

      const { state } = start({ form: [heading], expressionPolicy: 'strict' });

      expect(state.formHealth).toEqual({ status: 'ok' });
      expect(propsOf(state, 'title')['text']).toHaveLength(2);
    });
  });
});
