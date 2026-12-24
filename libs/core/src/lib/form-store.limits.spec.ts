import { describe, expect, it, vi } from 'vitest';
import { type ValidatorFn } from './form-validator';
import { createFormStore, type FormStore } from './form-store';
import { type FormStoreOptions, resolveStoreOptions } from './form-store-options';
import { type I18nTranslator, identityTranslator } from './i18n';
import { instancesByUid } from './instances/instances-by-uid';
import { type ExpressionFunctions } from './shared';
import { type ExpressionPolicy } from './utils/check-expression';
import { currentBudget } from './utils/computation-budget';

/**
 * The store option `limits`: the limits of a computation and the size of one value.
 *
 * Run: npx vitest run --config libs/core/vite.config.ts src/lib/form-store.limits.spec.ts
 */

// -----------------------------------------------------------------------------
// Test helpers
// -----------------------------------------------------------------------------

/** Fails an empty value when the validator has `required: true`. */
const requiredValidators: ValidatorFn<{ required?: boolean }> = (validator) => ({
  '~standard': {
    version: 1,
    vendor: 'test',
    validate: (value) =>
      validator?.required && !value ? { issues: [{ message: 'required' }] } : { value },
  },
});

type StoreConfig = {
  validators?: ValidatorFn<any>;
  limits?: FormStoreOptions['limits'];
  policy?: ExpressionPolicy;
  functions?: ExpressionFunctions;
  localization?: I18nTranslator;
};

const createStore = ({
  validators = requiredValidators,
  limits,
  policy = 'strict',
  functions = {},
  localization = identityTranslator(),
}: StoreConfig): FormStore =>
  createFormStore([], validators, 'eager', localization, functions, policy, undefined, {
    limits,
  });

const startForm = (
  config: StoreConfig,
  formDef: Record<string, any>,
  data: Record<string, any> = {},
) => {
  const store = createStore(config);
  store.dispatch({ type: 'INITIALIZE', payload: { formName: 'test', formDef } });
  const setData = (nextData: Record<string, any>) =>
    store.dispatch({ type: 'SET_DATA', payload: { data: nextData } });
  setData(data);
  return {
    store,
    setData,
    widget: (uid: string): any =>
      instancesByUid(store.getState().instances).get(uid)?.calculated?.current,
    text: (uid: string): unknown =>
      instancesByUid(store.getState().instances).get(uid)?.calculated?.current.props?.['text'],
    errors: () => store.getState().instances.errors,
    errorCodes: () =>
      Object.fromEntries(
        Object.entries(store.getState().instances.errors).map(([uid, { code }]) => [uid, code]),
      ),
  };
};

const heading = (uid: string, text: unknown) => ({
  uid,
  kind: 'display',
  type: 'heading',
  props: { text },
});

const rowsOf = (rowCount: number) => Array.from({ length: rowCount }, (_, index) => index);

/** An evaluation counts 1 step for the call, and 1 for each row. It builds a list of the rows. */
const COUNT_ROWS = '$form.rows.map(row => row).length';
const countingHeading = (uid: string) => heading(uid, `Rows: {{ ${COUNT_ROWS} }}`);

// -----------------------------------------------------------------------------
// The limits of a computation
// -----------------------------------------------------------------------------

describe('the limits of a computation', () => {
  const threeHeadings = {
    form: [countingHeading('first'), countingHeading('second'), countingHeading('third')],
  };

  it('stops 50 expressions that each stay below the limit of one evaluation', () => {
    // 900 rows give 811,801 steps, and the limit of one evaluation is 1,000,000.
    const nearTheLimit = '$form.rows.map(a => $form.rows.map(b => b)).length';
    const formDef = {
      form: Array.from({ length: 50 }, (_, index) =>
        heading(`text${index}`, `Rows: {{ ${nearTheLimit} }}`),
      ),
    };

    const { store, text, errors } = startForm({ limits: {} }, formDef, { rows: rowsOf(900) });

    expect(text('text0')).toBe('Rows: 900');
    expect(Object.keys(errors())).toHaveLength(49);
    expect(errors()['text0']).toBeUndefined();
    expect(errors()['text1']).toEqual({
      code: 51,
      message: expect.stringMatching(
        /^\[51\] All the expressions of the form together used more than 1000000 steps/,
      ),
      field: 'props.text',
      hasGoodUpdate: false,
    });
    expect(errors()['text49'].code).toBe(51);
    expect(store.getState().formHealth).toEqual({ status: 'ok' });
  });

  it('keeps the last good values of the widget at the limit and of each widget after it', () => {
    const { setData, text, errorCodes, errors } = startForm(
      { limits: { steps: 25 } },
      threeHeadings,
      {
        rows: rowsOf(3),
      },
    );
    expect(errorCodes()).toEqual({});

    setData({ rows: rowsOf(10) });

    expect(errorCodes()).toEqual({ third: 51 });
    expect(errors()['third'].hasGoodUpdate).toBe(true);
    expect([text('first'), text('second'), text('third')]).toEqual([
      'Rows: 10',
      'Rows: 10',
      'Rows: 3',
    ]);

    setData({ rows: rowsOf(20) });

    expect(errorCodes()).toEqual({ second: 51, third: 51 });
    expect(text('second')).toBe('Rows: 10');
  });

  it('starts the next computation with a new budget', () => {
    const { store, setData, text, errorCodes } = startForm(
      { limits: { steps: 25 } },
      threeHeadings,
      {
        rows: rowsOf(20),
      },
    );
    expect(errorCodes()).toEqual({ second: 51, third: 51 });
    expect(store.getState().stoppedAtLimit).toBe(true);

    setData({ rows: rowsOf(7) });

    expect(errorCodes()).toEqual({});
    expect(text('third')).toBe('Rows: 7');
    expect(store.getState()).not.toHaveProperty('stoppedAtLimit');
  });

  it('computes a widget after the limit that needs no evaluation', () => {
    const { widget, errorCodes } = startForm(
      { limits: { steps: 5 } },
      { form: [countingHeading('count'), heading('title', 'Orders')] },
      { rows: rowsOf(10) },
    );

    expect(errorCodes()).toEqual({ count: 51 });
    expect(widget('title').props.text).toBe('Orders');
  });

  it('has the default number of each limit that is not set', () => {
    expect(resolveStoreOptions({ limits: { steps: 5 } }, 'strict')).toMatchObject({
      computationLimits: { steps: 5, builtSize: 10_000_000 },
      maxValuePlaces: 100_000,
    });
    expect(resolveStoreOptions({ limits: { builtSize: 5 } }, 'strict').computationLimits).toEqual({
      steps: 1_000_000,
      builtSize: 5,
    });
  });

  it('counts what the expressions build together', () => {
    // Each heading builds a list of 10 rows, and its text has 6 more characters: "Rows: ".
    // The text of the result, "10", is a part of the evaluation. The value has 2 places.
    const { errorCodes, errors } = startForm({ limits: { builtSize: 40 } }, threeHeadings, {
      rows: rowsOf(10),
    });

    expect(errorCodes()).toEqual({ third: 51 });
    expect(errors()['third'].message).toContain('built or returned more than 40 characters');
  });

  describe('that show large values of the data', () => {
    const lists = (count: number) => ({
      form: rowsOf(count).map((index) => heading(`list${index}`, '{{ $form.rows }}')),
    });

    it('counts the places of the values, and stops many widgets that show one large list', () => {
      // No expression builds a list or uses a step. Each value has 100 places.
      const { store, errorCodes, errors } = startForm({ limits: { builtSize: 250 } }, lists(4), {
        rows: rowsOf(99),
      });

      expect(errorCodes()).toEqual({ list2: 51, list3: 51 });
      expect(errors()['list2'].message).toContain('built or returned more than 250 characters');
      expect(store.getState().stoppedAtLimit).toBe(true);
    });

    it('counts the places that it read of a value that is too large', () => {
      const { errorCodes } = startForm({ limits: { builtSize: 250, valuePlaces: 99 } }, lists(4), {
        rows: rowsOf(5_000),
      });

      expect(errorCodes()).toEqual({ list0: 52, list1: 52, list2: 51, list3: 51 });
    });

    it('still translates a label after the limit', () => {
      const localization = {
        ...identityTranslator(),
        translate: (key: string) => `translated ${key}`,
      } as I18nTranslator;
      const { errorCodes, text } = startForm(
        { limits: { builtSize: 50 }, localization },
        { form: [...lists(1).form, heading('title', { key: 'orders' })] },
        { rows: rowsOf(99) },
      );

      expect(errorCodes()).toEqual({ list0: 51 });
      expect(text('title')).toBe('translated orders');
    });

    it('has a new budget for each action', () => {
      const { setData, errorCodes } = startForm({ limits: { builtSize: 250 } }, lists(2), {
        rows: rowsOf(99),
      });

      setData({ rows: rowsOf(99) });

      expect(errorCodes()).toEqual({});
    });
  });

  describe('for the work of the form around the evaluations', () => {
    const repeaterOf = (...template: Record<string, unknown>[]) => ({
      uid: 'rows',
      kind: 'input',
      type: 'repeater',
      path: 'rows',
      props: { template: { uid: 'row', kind: 'layout', type: 'flex', children: template } },
    });
    const codesOf = (errorCodes: Record<string, number>) => Object.values(errorCodes);

    it('counts 1 step for each evaluation, also for one that uses no step', () => {
      const text = heading('text', '{{ $item.none }}'.repeat(10));
      const formDef = { form: [repeaterOf(text)] };
      const data = { rows: rowsOf(4) };

      expect(startForm({ limits: { steps: 40 } }, formDef, data).errorCodes()).toEqual({});
      expect(codesOf(startForm({ limits: { steps: 39 } }, formDef, data).errorCodes())).toEqual([
        51,
      ]);
    });

    it('counts the compile of a condition that names its row in a quoted text', () => {
      // Each row has another text, so the form compiles one for each row: 28 characters, 7 steps.
      const include = { when: "'rows.items' !== $form.none " };
      const formDef = { form: [repeaterOf({ ...heading('title', 'Order'), include })] };
      const data = { rows: rowsOf(4) };

      // 7 steps for the compile, and 1 for the evaluation.
      expect(startForm({ limits: { steps: 32 } }, formDef, data).errorCodes()).toEqual({});
      expect(codesOf(startForm({ limits: { steps: 31 } }, formDef, data).errorCodes())).toEqual([
        51,
      ]);
    });

    it('counts the characters of the definition in a text with a template', () => {
      const text = heading('text', `${'a'.repeat(1_000)}{{ $index }}`);

      const { errorCodes } = startForm(
        { limits: { builtSize: 3_100 } },
        { form: [repeaterOf(text)] },
        { rows: rowsOf(4) },
      );

      expect(codesOf(errorCodes())).toEqual([51]);
    });

    it('counts the characters of a translated text with a param', () => {
      const localization = {
        ...identityTranslator(),
        translate: (_key: string, params: { name: number }) => `${'a'.repeat(1_000)}${params.name}`,
      } as unknown as I18nTranslator;
      const text = heading('text', { key: 'long', params: { name: '$index' } });

      const { errorCodes } = startForm(
        { limits: { builtSize: 3_100 }, localization },
        { form: [repeaterOf(text)] },
        { rows: rowsOf(4) },
      );

      expect(codesOf(errorCodes())).toEqual([51]);
    });

    it('stops the translation of the labels of many lists, also after the limit', () => {
      const translate = vi.fn((key: string) => key);
      const options = rowsOf(10).map((index) => ({ label: { key: `label${index}` } }));

      startForm(
        { limits: { builtSize: 100 }, localization: { ...identityTranslator(), translate } },
        { form: [repeaterOf(heading('text', options))] },
        { rows: rowsOf(1_000) },
      );

      // One list has 31 places. 3 lists fit in the limit, and the 4th one passes it. After it, 3
      // lists fit in the limit one more time, and the 4th one passes it again.
      expect(translate).toHaveBeenCalledTimes(80);
    });

    it('counts the places of a param of a translation before the translator gets it', () => {
      const translate = vi.fn((key: string) => key);
      const { errorCodes, errors } = startForm(
        { limits: { valuePlaces: 50 }, localization: { ...identityTranslator(), translate } },
        {
          form: [
            heading('small', { key: 'small', params: { rows: '$form.few' } }),
            heading('large', { key: 'large', params: { rows: '$form.rows' } }),
          ],
        },
        { few: rowsOf(10), rows: rowsOf(60) },
      );

      expect(errorCodes()).toEqual({ large: 52 });
      expect(errors()['large'].field).toBe('props.text');
      expect(translate.mock.calls.map(([key]) => key)).toEqual(['small']);
    });
  });

  it('gives code 50 to the evaluation that passes its own limit', () => {
    const tooExpensive = '$form.rows.map(a => $form.rows.map(b => b)).length';
    const { errorCodes } = startForm(
      { limits: {} },
      { form: [heading('own', `{{ ${tooExpensive} }}`), countingHeading('after')] },
      { rows: rowsOf(1_100) },
    );

    expect(errorCodes()).toEqual({ own: 50, after: 51 });
  });

  describe('that the states of the form pass', () => {
    const formDef = {
      states: { long: `${COUNT_ROWS} > 5`, company: '$form.company' },
      form: [
        {
          uid: 'vat',
          kind: 'input',
          type: 'textinput',
          path: 'vat',
          include: { in: ['company'] },
        },
      ],
    };

    it('keep their last result, and the form health stays ok', () => {
      const { store, setData, widget } = startForm({ limits: { steps: 15 } }, formDef, {
        rows: rowsOf(3),
        company: true,
      });
      expect(store.getState().currentStates).toEqual(['company']);

      setData({ rows: rowsOf(20), company: true });

      // The input stays, so its value is in the data of an event.
      expect(store.getState().currentStates).toEqual(['company']);
      expect(widget('vat')).toBeDefined();
      expect(store.getState().formHealth).toEqual({ status: 'ok' });
      expect(store.getState().stoppedAtLimit).toBe(true);
    });

    it('are inactive in the first computation', () => {
      const { store } = startForm({ limits: { steps: 15 } }, formDef, {
        rows: rowsOf(20),
        company: true,
      });

      expect(store.getState().currentStates).toEqual([]);
    });

    it('keep no state that a new definition does not have', () => {
      const { store } = startForm({ limits: { steps: 15 } }, formDef, {
        rows: rowsOf(10),
        company: true,
      });
      expect(store.getState().currentStates).toEqual(['long', 'company']);

      store.dispatch({
        type: 'REPLACE_DEFINITION',
        payload: {
          formDef: {
            ...formDef,
            states: { first: `${COUNT_ROWS} > 5`, second: `${COUNT_ROWS} > 5`, company: 'false' },
          },
        },
      });

      expect(store.getState().currentStates).toEqual(['company']);
      expect(store.getState().stoppedAtLimit).toBe(true);
    });

    it('stay active when an input appears after a submit and the second pass goes over the limit', () => {
      const { store, setData, widget } = startForm(
        { limits: { steps: 15 } },
        {
          states: { company: `$form.company && ${COUNT_ROWS} > 0` },
          form: [{ ...formDef.form[0], validator: { required: true } }],
        },
        { rows: rowsOf(10), company: false },
      );
      store.dispatch({ type: 'VALIDATE_ALL' });

      setData({ rows: rowsOf(10), company: true });

      expect(store.getState().stoppedAtLimit).toBe(true);
      expect(store.getState().currentStates).toEqual(['company']);
      expect(widget('vat')).toBeDefined();
      expect(store.getState().validations).toEqual({ vat: ['required'] });
      expect(store.getState().isFormValid).toBe(false);
    });
  });

  it('gives no error to a widget within the limit when an input appears after a submit', () => {
    const { store, setData, widget, errorCodes } = startForm(
      { limits: { steps: 15 } },
      {
        form: [
          heading('status', "{{ $errors.vat ? 'Wrong' : 'Right' }}"),
          {
            uid: 'vat',
            kind: 'input',
            type: 'textinput',
            path: 'vat',
            validator: { required: true },
            include: { when: '$form.company' },
          },
          heading('expensive', `{{ ${COUNT_ROWS} }}`),
        ],
      },
      { rows: rowsOf(2), company: false },
    );
    store.dispatch({ type: 'VALIDATE_ALL' });

    // The new message needs a second computation in this action, and the limit is passed already.
    setData({ rows: rowsOf(20), company: true });

    expect(store.getState().validations).toEqual({ vat: ['required'] });
    expect(errorCodes()).toEqual({ expensive: 51 });
    expect(widget('status').props.text).toBe('Right');
  });

  describe('and the validation', () => {
    const count = (uid: string) => heading(uid, `{{ ${COUNT_ROWS} }}`);
    const name = {
      uid: 'name',
      kind: 'input',
      type: 'textinput',
      path: 'name',
      validator: { required: true },
    };
    /** Runs a rule `check` of the validator, which is a function of an expression. */
    const checkValidators =
      (catchesErrors: boolean): ValidatorFn<any> =>
      (validator) => ({
        '~standard': {
          version: 1,
          vendor: 'test',
          validate: (value) => {
            try {
              return validator?.check?.(value) === false
                ? { issues: [{ message: 'wrong' }] }
                : { value };
            } catch (error) {
              if (catchesErrors) {
                return { value };
              }
              throw error;
            }
          },
        },
      });

    it('finds an empty input at the submit that computes the input for the first time', () => {
      const { store, errorCodes } = startForm(
        { limits: { steps: 15 } },
        { form: [count('expensive'), { ...name, props: { rows: `{{ ${COUNT_ROWS} }}` } }] },
        { rows: rowsOf(10), name: '' },
      );
      expect(errorCodes()).toEqual({ name: 51 });

      // The form keeps the result of the first text, so everything fits in the limit now.
      store.dispatch({ type: 'VALIDATE_ALL' });

      expect(store.getState()).not.toHaveProperty('stoppedAtLimit');
      expect(errorCodes()).toEqual({});
      expect(store.getState().validations).toEqual({ name: ['required'] });
      expect(store.getState().touchedControls).toEqual({ name: true });
      expect(store.getState().isFormValid).toBe(false);
    });

    it('checks a touched input again with the first complete computation after the limit', () => {
      const { store, setData } = startForm(
        { limits: { steps: 15 } },
        {
          form: [
            count('expensive'),
            { ...name, validator: { required: `{{ ${COUNT_ROWS} > 5 }}` } },
          ],
        },
        { rows: rowsOf(2), name: '' },
      );
      store.dispatch({
        type: 'ATTEMPT_VALIDATION',
        payload: { uid: 'name', path: 'name', reason: 'blur' },
      });
      expect(store.getState().validations['name'] ?? []).toEqual([]);

      setData({ rows: rowsOf(10), name: '' });
      expect(store.getState().stoppedAtLimit).toBe(true);
      setData({ rows: rowsOf(6), name: '' });

      expect(store.getState()).not.toHaveProperty('stoppedAtLimit');
      expect(store.getState().validations).toEqual({ name: ['required'] });
    });

    it('computes the form one time after the limit when no message changed, so the form is in the limit again', () => {
      const { store, setData } = startForm(
        { limits: { steps: 15 } },
        { form: [{ ...name, label: `{{ ${COUNT_ROWS} }}` }] },
        { rows: rowsOf(10), name: 'Ada' },
      );
      store.dispatch({ type: 'VALIDATE_ALL' });
      setData({ rows: rowsOf(20), name: 'Ada' });
      expect(store.getState().stoppedAtLimit).toBe(true);

      setData({ rows: rowsOf(10), name: 'Ada' });

      expect(store.getState()).not.toHaveProperty('stoppedAtLimit');
      expect(store.getState().isFormValid).toBe(true);
    });

    it('has a budget of its own, so a correct input gets no error after the texts used the budget', () => {
      const show = { when: '$form.show' };
      const { store, setData } = startForm(
        { limits: { steps: 5 }, validators: checkValidators(false) },
        {
          form: [
            { ...name, validator: { check: "{{ value => value === 'Ada' }}" } },
            count('expensive'),
            { ...name, uid: 'extra', path: 'extra', validator: {}, include: show },
          ],
        },
        { rows: [], name: 'Ada', show: false },
      );
      store.dispatch({ type: 'VALIDATE_ALL' });

      setData({ rows: rowsOf(10), name: 'Ada', show: true });

      expect(store.getState().stoppedAtLimit).toBe(true);
      expect(store.getState().validations['name'] ?? []).toEqual([]);
      expect(store.getState().isFormValid).toBe(true);
    });

    it('marks the state when a rule passes the limit, also when the validator of the host hides the error', () => {
      const { store } = startForm(
        { limits: { steps: 5 }, validators: checkValidators(true) },
        {
          form: [{ ...name, validator: { check: '{{ value => value.map(x => x).length > 0 }}' } }],
        },
        { name: rowsOf(10) },
      );
      expect(store.getState()).not.toHaveProperty('stoppedAtLimit');

      store.dispatch({ type: 'VALIDATE_ALL' });

      expect(store.getState().stoppedAtLimit).toBe(true);
    });
  });

  it('gives a widget whose condition is after the limit code 51 and the result of before', () => {
    const isLong = `${COUNT_ROWS} > 5`;
    const makeInput = (uid: string) => ({
      uid,
      kind: 'input',
      type: 'textinput',
      path: uid,
      disabled: { when: isLong },
    });
    const { setData, widget, errors } = startForm(
      { limits: { steps: 15 } },
      { form: [makeInput('first'), makeInput('second')] },
      { rows: rowsOf(3) },
    );
    expect(errors()).toEqual({});

    setData({ rows: rowsOf(10) });

    expect(widget('first').disabled).toBe(true);
    expect(widget('second').disabled).toBe(false);
    expect(errors()).toMatchObject({
      second: { code: 51, field: 'disabled.when', hasGoodUpdate: true },
    });
  });

  it('computes the conditions of every widget before the first text, so a button after an expensive text still gets the correct disabled value', () => {
    const { setData, widget, errorCodes } = startForm(
      { limits: { steps: 15 } },
      {
        states: { locked: '$form.locked' },
        form: [
          countingHeading('expensive'),
          countingHeading('afterwards'),
          {
            uid: 'save',
            kind: 'action',
            type: 'button',
            label: 'Save',
            disabled: { when: '$form.locked' },
          },
          {
            uid: 'remove',
            kind: 'action',
            type: 'button',
            label: 'Remove',
            'disabled.locked': true,
          },
        ],
      },
      { rows: rowsOf(3), locked: false },
    );
    expect([widget('save').disabled, widget('remove').disabled]).toEqual([false, undefined]);

    setData({ rows: rowsOf(20), locked: true });

    expect(errorCodes()).toEqual({ expensive: 51, afterwards: 51 });
    expect([widget('save').disabled, widget('remove').disabled]).toEqual([true, true]);

    setData({ rows: rowsOf(20), locked: false });

    expect(errorCodes()).toEqual({ expensive: 51, afterwards: 51 });
    expect([widget('save').disabled, widget('remove').disabled]).toEqual([false, undefined]);
  });

  it('keeps the active states when an input appears after a submit and the texts used the budget', () => {
    const { store, setData, errorCodes } = startForm(
      { limits: { steps: 15 } },
      {
        states: { company: '$form.company' },
        form: [
          countingHeading('expensive'),
          {
            uid: 'vat',
            kind: 'input',
            type: 'textinput',
            path: 'vat',
            validator: { required: true },
            include: { in: ['company'] },
          },
        ],
      },
      { rows: rowsOf(3), company: false },
    );
    store.dispatch({ type: 'VALIDATE_ALL' });
    expect(store.getState().isFormValid).toBe(true);

    // The input appears, so the form validates it and computes everything a second time.
    setData({ rows: rowsOf(20), company: true });

    expect(errorCodes()).toEqual({ expensive: 51 });
    expect(store.getState().currentStates).toEqual(['company']);
    expect(store.getState().validations).toEqual({ vat: ['required'] });
    expect(store.getState().isFormValid).toBe(false);
  });

  it('counts no value that the form keeps from the computation before', () => {
    const { store, setData, errorCodes } = startForm(
      { limits: { steps: 25 } },
      {
        form: [
          heading('kept', '{{ $meta.rows.map(row => row) }}'),
          heading('alsoKept', '{{ $meta.rows.map(row => row) }}'),
          countingHeading('count'),
        ],
      },
    );
    store.dispatch({ type: 'SET_META', payload: { meta: { rows: rowsOf(10) } } });
    // 11 steps for each of the first two texts, and 4 for the third one.
    setData({ rows: rowsOf(3) });
    expect(errorCodes()).toEqual({});

    setData({ rows: rowsOf(20) });

    expect(errorCodes()).toEqual({});

    // A new list in `$meta` evaluates the first two texts again.
    store.dispatch({ type: 'SET_META', payload: { meta: { rows: rowsOf(10) } } });

    expect(errorCodes()).toEqual({ count: 51 });
  });

  it('stops a language change that needs too much work, and marks the state until the next computation', () => {
    const lang = { current: 'en-US' };
    const localization = {
      ...identityTranslator(),
      get lang() {
        return lang.current;
      },
    } as I18nTranslator;
    const { store, setData, errorCodes } = startForm(
      { limits: { steps: 25 }, localization },
      {
        form: [
          heading('kept', '{{ $meta.rows.map(row => row) }}'),
          heading('alsoKept', '{{ $meta.rows.map(row => row) }}'),
          countingHeading('count'),
        ],
      },
      { rows: [] },
    );
    store.dispatch({ type: 'SET_META', payload: { meta: { rows: rowsOf(10) } } });
    setData({ rows: rowsOf(10) });
    expect(errorCodes()).toEqual({});

    // Each text is evaluated again in the new language: 33 steps.
    lang.current = 'es-ES';
    store.dispatch({ type: 'SET_LANGUAGE', payload: { lang: 'es-ES' } });

    expect(errorCodes()).toEqual({ count: 51 });
    expect(store.getState().stoppedAtLimit).toBe(true);

    // The two kept texts have the new language now.
    setData({ rows: rowsOf(10) });

    expect(errorCodes()).toEqual({});
    expect(store.getState()).not.toHaveProperty('stoppedAtLimit');
  });

  it('sets no mark for a language change within the limits', () => {
    const { store } = startForm({ limits: { steps: 25 } }, threeHeadings, { rows: [] });

    store.dispatch({ type: 'SET_LANGUAGE', payload: { lang: 'es-ES' } });

    expect(store.getState()).not.toHaveProperty('stoppedAtLimit');
  });

  it('keeps the mark of the state for an action that computes nothing', () => {
    const { store } = startForm({ limits: { steps: 5 } }, threeHeadings, { rows: rowsOf(10) });

    store.dispatch({ type: 'INJECT_VALIDATION_ISSUES', payload: { path: 'other', issues: null } });

    expect(store.getState().stoppedAtLimit).toBe(true);
  });

  it('is separate for a form that a translator reads while the outer form computes', () => {
    const inner = startForm({ limits: { steps: 15 } }, { form: [countingHeading('inner')] });
    const localization = {
      ...identityTranslator(),
      translate: (key: string) => {
        inner.setData({ rows: rowsOf(key === 'small' ? 10 : 20) });
        return String(inner.text('inner'));
      },
    } as I18nTranslator;

    const outer = startForm(
      { limits: { steps: 15 }, localization },
      {
        form: [
          heading('small', { key: 'small' }),
          countingHeading('count'),
          heading('large', { key: 'large' }),
        ],
      },
      { rows: rowsOf(10) },
    );

    expect(outer.errorCodes()).toEqual({});
    expect(outer.text('small')).toBe('Rows: 10');
    expect(outer.text('count')).toBe('Rows: 10');
    expect(inner.errorCodes()).toEqual({ inner: 51 });
    expect(outer.store.getState()).not.toHaveProperty('stoppedAtLimit');
  });

  it('does not hold for a form without the option that a form with it reads', () => {
    const inner = startForm({}, { form: [countingHeading('inner')] });
    const localization = {
      ...identityTranslator(),
      translate: () => {
        inner.setData({ rows: rowsOf(50) });
        return String(inner.text('inner'));
      },
    } as I18nTranslator;

    const outer = startForm(
      { limits: { steps: 15 }, localization },
      { form: [heading('title', { key: 'title' })] },
    );

    expect(outer.text('title')).toBe('Rows: 50');
    expect(outer.errorCodes()).toEqual({});
  });

  it('ends with the action also when the reducer throws', () => {
    const { store } = startForm({ limits: { steps: 15 } }, threeHeadings);

    expect(() => store.dispatch({ type: 'UNKNOWN' } as never)).toThrow();

    expect(currentBudget()).toBeUndefined();
  });

  it.each([
    ['the policy is warn', { limits: { steps: 5, builtSize: 5 }, policy: 'warn' } as const],
    ['the form has no option', {}],
  ])('has no effect when %s', (_, config) => {
    const { store, errorCodes } = startForm(config, threeHeadings, { rows: rowsOf(20) });

    expect(errorCodes()).toEqual({});
    expect(store.getState()).not.toHaveProperty('stoppedAtLimit');
  });
});

// -----------------------------------------------------------------------------
// The size of one value
// -----------------------------------------------------------------------------

describe('the limit of the places of one value', () => {
  const DOUBLED_LIST = `{{ [${'0, '.repeat(27)}0].reduce((list, zero) => [list, list], []) }}`;
  const itemsWidget = (uid: string, items: unknown) => ({
    uid,
    kind: 'display',
    type: 'app-table',
    props: { items },
  });

  it.each<[string, unknown, Record<string, any>]>([
    ['a list that is doubled 28 times', DOUBLED_LIST, {}],
    [
      '3,000 rows with one list of 3,000 numbers',
      '{{ $form.rows.map(row => $form.rows) }}',
      { rows: rowsOf(3_000) },
    ],
    ['a text of 10,000,000 characters', '{{ $fn.longText() }}', {}],
    ['a text of 10,000,000 characters and other text', 'Text: {{ $fn.longText() }}', {}],
  ])('gives the widget an error for %s, and the other widgets work', (_, items, data) => {
    const { store, widget, errors } = startForm(
      { limits: {}, functions: { longText: () => 'a'.repeat(10_000_000) } },
      { form: [itemsWidget('table', items), heading('title', 'Total: {{ 1 + 1 }}')] },
      data,
    );

    expect(errors()).toEqual({
      table: {
        code: 52,
        message: expect.stringMatching(/^\[52\] The value has more than 100000 places\./),
        field: 'props.items',
        hasGoodUpdate: false,
      },
    });
    expect(widget('title').props.text).toBe('Total: 2');
    expect(store.getState().formHealth).toEqual({ status: 'ok' });
    // The limit of a value is not the limit of a computation.
    expect(store.getState()).not.toHaveProperty('stoppedAtLimit');
  });

  it('accepts a table of 1,000 rows and 20 columns with the default limit', () => {
    const rows = rowsOf(1_000).map((row) =>
      Object.fromEntries(rowsOf(20).map((column) => [`column${column}`, `cell ${row} ${column}`])),
    );
    const { widget, errors } = startForm(
      { limits: {} },
      { form: [itemsWidget('table', '{{ $form.rows }}')] },
      { rows },
    );

    expect(errors()).toEqual({});
    expect(widget('table').props.items).toBe(rows);
  });

  it('keeps the last good value of the widget, and gives the next value within the limit', () => {
    const { setData, widget, errorCodes, errors } = startForm(
      { limits: { valuePlaces: 10 } },
      { form: [itemsWidget('table', '{{ $form.rows.map(row => row) }}')] },
      { rows: rowsOf(3) },
    );

    setData({ rows: rowsOf(10) });

    expect(errorCodes()).toEqual({ table: 52 });
    expect(errors()['table'].hasGoodUpdate).toBe(true);
    expect(widget('table').props.items).toEqual([0, 1, 2]);

    setData({ rows: rowsOf(9) });

    expect(errorCodes()).toEqual({});
    expect(widget('table').props.items).toHaveLength(9);
  });

  it('counts a list two times when the value holds it two times', () => {
    const { errorCodes } = startForm(
      { limits: { valuePlaces: 10 } },
      {
        form: [
          itemsWidget('once', '{{ [$form.rows] }}'),
          itemsWidget('twice', '{{ [$form.rows, $form.rows] }}'),
        ],
      },
      { rows: rowsOf(5) },
    );

    expect(errorCodes()).toEqual({ twice: 52 });
  });

  it('counts a result one time while the form keeps it', () => {
    const readPlaces = vi.fn();
    const rows = new Proxy(rowsOf(5), {
      getOwnPropertyDescriptor: (target, key) => {
        if (key === '0') {
          readPlaces();
        }
        return Reflect.getOwnPropertyDescriptor(target, key);
      },
    });
    const { store, setData, widget, errors } = startForm(
      { limits: { valuePlaces: 10 } },
      { form: [itemsWidget('table', '{{ $meta.rows }}'), countingHeading('count')] },
      { rows: [] },
    );
    store.dispatch({ type: 'SET_META', payload: { meta: { rows } } });
    expect(errors()).toEqual({});
    expect(widget('table').props.items).toBe(rows);
    expect(readPlaces).toHaveBeenCalledTimes(1);

    setData({ rows: rowsOf(2) });
    setData({ rows: rowsOf(3) });

    expect(readPlaces).toHaveBeenCalledTimes(1);
  });

  it('counts each new result of a host function, also when it is the object of before', () => {
    const rows = rowsOf(5);
    const { setData, widget, errorCodes } = startForm(
      { limits: { valuePlaces: 10 }, functions: { rows: () => rows } },
      { form: [itemsWidget('table', '{{ $fn.rows($form.page) }}')] },
      { page: 1 },
    );
    expect(errorCodes()).toEqual({});

    rows.push(...rowsOf(20));
    setData({ page: 2 });

    expect(errorCodes()).toEqual({ table: 52 });
    expect(widget('table').props.items).toBe(rows);
  });

  it('holds for a label, for a rule of a validator and for a translation', () => {
    const localization = {
      ...identityTranslator(),
      translate: (key: string) => (key === 'long' ? 'a'.repeat(1_000) : rowsOf(20)),
    } as unknown as I18nTranslator;
    const input = (uid: string, fields: Record<string, unknown>) => ({
      uid,
      kind: 'input',
      type: 'textinput',
      path: uid,
      ...fields,
    });
    const { errors } = startForm(
      { limits: { valuePlaces: 10 }, localization },
      {
        form: [
          input('label', { label: 'Rows: {{ $form.rows }}' }),
          input('rule', { validator: { type: 'string', enum: '{{ $form.rows }}' } }),
          heading('translated', { key: 'long' }),
          itemsWidget('translatedList', { key: 'list' }),
          itemsWidget('nested', [{ key: 'long' }, { label: 'plain' }]),
        ],
      },
      { rows: rowsOf(2_000) },
    );

    expect(Object.entries(errors()).map(([uid, { code, field }]) => [uid, code, field])).toEqual([
      ['label', 52, 'label'],
      ['rule', 52, 'validator'],
      ['translated', 52, 'props.text'],
      ['translatedList', 52, 'props.items'],
      ['nested', 52, 'props.items'],
    ]);
  });

  it('counts the texts that replace the translation configs of a result of the translator', () => {
    const localization = {
      ...identityTranslator(),
      translate: (key: string) =>
        key === 'list' ? [{ key: 'long' }, { key: 'long' }] : 'a'.repeat(400),
    } as unknown as I18nTranslator;
    const definition = { form: [itemsWidget('table', { key: 'list' })] };

    expect(
      startForm({ limits: { valuePlaces: 10 }, localization }, definition).errorCodes(),
    ).toEqual({ table: 52 });
    expect(
      startForm({ limits: { valuePlaces: 11 }, localization }, definition).errorCodes(),
    ).toEqual({});
  });

  it('does not count a value of the form definition or of a prop override', () => {
    const { store, widget, errorCodes } = startForm(
      { limits: { valuePlaces: 10 } },
      { form: [itemsWidget('table', rowsOf(50))] },
    );
    expect(errorCodes()).toEqual({});

    store.dispatch({
      type: 'OVERRIDE_WIDGET_PROP',
      payload: { uid: 'table', prop: 'items', value: rowsOf(60) },
    });

    expect(errorCodes()).toEqual({});
    expect(widget('table').props.items).toHaveLength(60);
  });

  it('holds with the policy warn too', () => {
    const { errorCodes } = startForm(
      { limits: { valuePlaces: 10 }, policy: 'warn' },
      { form: [itemsWidget('table', '{{ $form.rows }}')] },
      { rows: rowsOf(20) },
    );

    expect(errorCodes()).toEqual({ table: 52 });
  });

  it('does not hold without the option', () => {
    const { errors } = startForm({}, { form: [itemsWidget('table', DOUBLED_LIST)] });

    expect(errors()).toEqual({});
  });
});
