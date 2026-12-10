import { type StandardSchemaV1 } from '@standard-schema/spec';
import { describe, expect, it } from 'vitest';
import { type ValidatorFn } from '../form-validator';
import { type FormWidget } from '../form-widget';
import { type I18nTranslator, type TranslationKey } from '../i18n';
import { instancesByUid } from '../instances/instances-by-uid';
import { type Action } from './actions';
import { createInitialState, type DerivedWidget, type State } from './model';
import { reducer } from './reducer';

/**
 * The language change of a form, checked through the reducer: each test sends `INITIALIZE`,
 * sometimes `SET_DATA` and more actions, then `SET_LANGUAGE`, and reads the computed widgets,
 * `lang` and the form health of the state that results.
 *
 * Run: npx vitest run --config libs/core/vite.config.ts src/lib/store/reducer.language-change.spec.ts
 */

// -----------------------------------------------------------------------------
// Test helpers
// -----------------------------------------------------------------------------

// A helper of one widget has the type of an entry of a `Record`, without `undefined`, so a read
// of a field of a missing widget throws.

/** The instance of a uid, the hidden ones too. */
const instanceOf = (state: State, uid: string) => instancesByUid(state.instances).get(uid);

/** The computed widget of a uid. `undefined` while the widget is hidden. */
const calculatedOf = (state: State, uid: string) =>
  instanceOf(state, uid)?.calculated as DerivedWidget<FormWidget<string>>;

/** The computed widget of every instance that has one, by uid. */
const calculatedByUid = (state: State) => {
  const calculated: Record<string, DerivedWidget<FormWidget<string>>> = {};
  for (const [uid, instance] of instancesByUid(state.instances)) {
    if (instance.calculated !== undefined) {
      calculated[uid] = instance.calculated;
    }
  }
  return calculated;
};

/**
 * A translator whose language can change. A translation is `<language>:<key>`. While `broken` is
 * true, every translation throws an `Error` without a code. While `brokenLang` is true, the read
 * of `lang` throws, which no widget causes.
 */
const makeTranslator = () => {
  let lang = 'en-US';
  const translator = {
    broken: false,
    brokenLang: false,
    keys: [] as TranslationKey[],
    get lang() {
      if (translator.brokenLang) {
        throw new Error('no language');
      }
      return lang;
    },
    setLang(nextLang: string) {
      lang = nextLang;
    },
    translate(key: TranslationKey): string {
      translator.keys.push(key);
      if (translator.broken) {
        throw new Error('no catalog');
      }
      return `${lang}:${key}`;
    },
    subscribe(): () => void {
      return () => undefined;
    },
  } satisfies I18nTranslator & Record<string, unknown>;
  return translator;
};

/** No test of this file validates an input, so the validator accepts every value. */
const validators: ValidatorFn<unknown> = (): StandardSchemaV1 => ({
  '~standard': {
    version: 1,
    vendor: 'reducer-spec',
    validate: (value: unknown) => ({ value }),
  },
});

/**
 * Makes a reducer with a new translator.
 *
 * @returns The reducer, the translator, and `changeLanguage`, which changes the language of the
 *   translator first and then sends `SET_LANGUAGE`, as the bindings do.
 */
const makeForm = () => {
  const translator = makeTranslator();
  const reduce = reducer({
    validators,
    validateOn: 'eager',
    localization: translator,
    functions: {},
  });
  const changeLanguage = (state: State, lang: string): State => {
    translator.setLang(lang);
    return reduce(state, { type: 'SET_LANGUAGE', payload: { lang } });
  };
  return { reduce, translator, changeLanguage };
};

const init = (form: Record<string, unknown>[]): Action => ({
  type: 'INITIALIZE',
  payload: { formName: 'test-form', formDef: { form } },
});

const setData = (data: Record<string, any>): Action => ({
  type: 'SET_DATA',
  payload: { data },
});

/** A heading whose text is the translation of the key `title`. */
const translatedTitle = {
  uid: 'title',
  kind: 'display',
  type: 'heading',
  props: { text: { key: 'title' } },
};

const textOf = (state: State, uid: string): unknown =>
  calculatedOf(state, uid).current.props?.['text'];

// -----------------------------------------------------------------------------
// Tests
// -----------------------------------------------------------------------------

describe('reducer: SET_LANGUAGE', () => {
  it('computes no widget for a language change directly after INITIALIZE', () => {
    const { reduce, translator, changeLanguage } = makeForm();
    const initialized = [init([translatedTitle])].reduce(reduce, createInitialState('en-US'));

    const next = changeLanguage(initialized, 'es-ES');

    expect(next.formHealth).toEqual({ status: 'ok' });
    expect(next.lang).toBe('es-ES');
    expect(calculatedByUid(next)).toEqual({});
    expect(translator.keys).toEqual([]);
  });

  it('keeps a health that the app set and translates the props', () => {
    const { reduce, changeLanguage } = makeForm();
    const appHealth = { status: 'errored' as const, code: 30, message: '[30] no widget' };
    const errored = [
      init([translatedTitle]),
      setData({}),
      { type: 'SET_FORM_HEALTH', payload: { formHealth: appHealth } } satisfies Action,
    ].reduce(reduce, createInitialState('en-US'));
    expect(textOf(errored, 'title')).toBe('en-US:title');

    const next = changeLanguage(errored, 'es-ES');

    expect(next.formHealth).toEqual(appHealth);
    expect(next.lang).toBe('es-ES');
    expect(textOf(next, 'title')).toBe('es-ES:title');
  });

  it('keeps a health that the app set when the props of the language change fail as a whole', () => {
    const { reduce, translator, changeLanguage } = makeForm();
    const appHealth = { status: 'errored' as const, code: 30, message: '[30] no widget' };
    const errored = [
      init([translatedTitle]),
      setData({}),
      { type: 'SET_FORM_HEALTH', payload: { formHealth: appHealth } } satisfies Action,
    ].reduce(reduce, createInitialState('en-US'));

    translator.brokenLang = true;
    const next = changeLanguage(errored, 'es-ES');

    expect(next.formHealth).toEqual(appHealth);
    expect(next.lang).toBe('es-ES');
    expect(textOf(next, 'title')).toBe('en-US:title');
  });

  it('gives the health an error with code 12 when the props of the language change fail as a whole on a healthy form', () => {
    const { reduce, translator, changeLanguage } = makeForm();
    const healthy = [init([translatedTitle]), setData({})].reduce(
      reduce,
      createInitialState('en-US'),
    );

    translator.brokenLang = true;
    const next = changeLanguage(healthy, 'es-ES');

    expect(next.formHealth).toEqual({
      status: 'errored',
      code: 12,
      message: '[12] no language',
    });
    expect(next.instances.errors).toEqual({});
    expect(textOf(next, 'title')).toBe('en-US:title');
  });

  it('keeps the new language and the previous widgets when the translator throws on a healthy form', () => {
    const { reduce, translator, changeLanguage } = makeForm();
    const healthy = [init([translatedTitle]), setData({})].reduce(
      reduce,
      createInitialState('en-US'),
    );
    expect(healthy.formHealth).toEqual({ status: 'ok' });

    translator.broken = true;
    const next = changeLanguage(healthy, 'es-ES');

    expect(next.formHealth).toEqual({ status: 'ok' });
    expect(next.instances.errors).toEqual({
      title: { code: 12, message: '[12] no catalog', field: 'props.text', hasGoodUpdate: true },
    });
    expect(next.lang).toBe('es-ES');
    // The instance of the title holds the error, so the tree is a new object. Every computed
    // widget is the object of before.
    const calculatedBefore = calculatedByUid(healthy);
    const calculatedAfter = calculatedByUid(next);
    expect(Object.keys(calculatedAfter)).toEqual(Object.keys(calculatedBefore));
    for (const uid of Object.keys(calculatedBefore)) {
      expect(calculatedAfter[uid]).toBe(calculatedBefore[uid]);
    }
    expect(textOf(next, 'title')).toBe('en-US:title');
  });

  it('keeps the health with code 11 of a failed derive when the props of the language change compute', () => {
    const { reduce, changeLanguage } = makeForm();
    const users = {
      uid: 'users',
      kind: 'input',
      type: 'repeater',
      path: 'users',
      props: {
        template: {
          uid: 'userRow',
          kind: 'layout',
          type: 'flex',
          children: [
            { uid: 'userName', kind: 'input', type: 'textinput', path: 'people.items.name' },
          ],
        },
      },
    };
    const healthy = [init([translatedTitle, users]), setData({ users: [] })].reduce(
      reduce,
      createInitialState('en-US'),
    );
    expect(healthy.formHealth).toEqual({ status: 'ok' });
    // The path of the input of the new row is outside the row, so the whole derive fails.
    const failed = reduce(healthy, setData({ users: [{}] }));
    const failedHealth = {
      status: 'errored',
      code: 11,
      message: '[11] Path "people.items.name" is not inside the repeater row "users.items".',
    };
    expect(failed.formHealth).toEqual(failedHealth);

    const next = changeLanguage(failed, 'es-ES');

    expect(next.formHealth).toEqual(failedHealth);
    expect(textOf(next, 'title')).toBe('es-ES:title');
    // The failed derive made no entry for the widget of the new row.
    expect(calculatedByUid(next)).not.toHaveProperty('userName[0]');
  });
});
