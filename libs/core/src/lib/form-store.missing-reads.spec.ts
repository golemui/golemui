import { describe, expect, it } from 'vitest';
import { type ValidatorFn } from './form-validator';
import { createFormStore } from './form-store';
import { type FormStoreOptions } from './form-store-options';
import { type I18nTranslator, identityTranslator } from './i18n';
import { instancesByUid } from './instances/instances-by-uid';

/**
 * The store option `missingReadsGiveUndefined`, in each place of a form that has an expression.
 *
 * Run: npx vitest run --config libs/core/vite.config.ts src/lib/form-store.missing-reads.spec.ts
 */

// -----------------------------------------------------------------------------
// Test helpers
// -----------------------------------------------------------------------------

const acceptEveryValue: ValidatorFn<any> = () => ({
  '~standard': { version: 1, vendor: 'test', validate: (value) => ({ value }) },
});

const policies = ['warn', 'strict'] as const;

type StoreConfig = {
  policy: (typeof policies)[number];
  options?: FormStoreOptions;
  localization?: I18nTranslator;
};

const startForm = (
  { policy, options, localization = identityTranslator() }: StoreConfig,
  formDef: Record<string, any>,
  data: Record<string, any> = {},
) => {
  const store = createFormStore(
    [],
    acceptEveryValue,
    'eager',
    localization,
    {},
    policy,
    undefined,
    options,
  );
  store.dispatch({ type: 'INITIALIZE', payload: { formName: 'test', formDef } });
  store.dispatch({ type: 'SET_DATA', payload: { data } });
  const widget = (uid: string): any =>
    instancesByUid(store.getState().instances).get(uid)?.calculated?.current;
  return { store, widget, errors: () => store.getState().instances.errors };
};

const heading = (uid: string, text: unknown) => ({
  uid,
  kind: 'display',
  type: 'heading',
  props: { text },
});

// -----------------------------------------------------------------------------
// Specs
// -----------------------------------------------------------------------------

describe.each(policies)('the option missingReadsGiveUndefined with the policy %s', (policy) => {
  const withOption: StoreConfig = { policy, options: { missingReadsGiveUndefined: true } };
  const withoutOption: StoreConfig = { policy };

  const formDef = {
    states: { known: '$form.user.address.city === undefined' },
    form: [
      heading('text', 'City: {{ $form.user.address.city }}.'),
      heading('whole', '{{ $form.user.address.city }}'),
      heading('method', '{{ $form.user.rows.map(row => row.id).length }}'),
      heading('translated', { key: 'city', params: { city: '$form.user.address.city' } }),
      {
        uid: 'name',
        kind: 'input',
        type: 'textinput',
        path: 'name',
        label: 'Name of {{ $form.user.address.city }}',
        disabled: { when: '!$form.user.address.city' },
        validator: { type: 'string', maxLength: '{{ $form.user.limits.name }}' },
      },
      { ...heading('state', 'known'), include: { in: ['known'] } },
      {
        uid: 'users',
        kind: 'input',
        type: 'repeater',
        path: 'users',
        props: {
          template: {
            uid: 'row',
            kind: 'layout',
            type: 'flex',
            children: [
              {
                ...heading('city', '{{ $item.address.city }}'),
                exclude: { when: '$form.users.items.address.city.hidden' },
              },
            ],
          },
        },
      },
    ],
  };

  it('computes every text, condition, param and rule that reads through a missing value', () => {
    const { store, widget, errors } = startForm(withOption, formDef, { users: [{}] });

    expect(errors()).toEqual({});
    expect(store.getState().currentStates).toEqual(['known']);
    expect(widget('text').props.text).toBe('City: .');
    expect(widget('whole').props.text).toBeUndefined();
    expect(widget('method').props.text).toBeUndefined();
    expect(widget('name')).toMatchObject({
      label: 'Name of ',
      disabled: true,
      validator: { type: 'string' },
    });
    expect(widget('state')).toBeDefined();
    expect(widget('city[0]').props.text).toBeUndefined();
  });

  it('gives each of these widgets an error without the option', () => {
    const { store, errors } = startForm(withoutOption, formDef, { users: [{}] });

    expect(Object.keys(errors())).toEqual([
      'text',
      'whole',
      'method',
      'translated',
      'name',
      'city[0]',
    ]);
    expect(store.getState().currentStates).toEqual([]);
  });

  it('gives the translator the param with the value undefined', () => {
    const translations: unknown[] = [];
    const localization: I18nTranslator = {
      ...identityTranslator(),
      translate: (key, params) => {
        translations.push(params);
        return key;
      },
    };

    startForm(
      { ...withOption, localization },
      { form: [heading('title', { key: 'city', params: { city: '$form.user.city' } })] },
    );

    expect(translations).toHaveLength(1);
    expect(translations[0]).toHaveProperty('city', undefined);
  });

  it('holds for the params of a translation config that the translator returns', () => {
    const localization = {
      ...identityTranslator(),
      translate: (key: string, params: Record<string, unknown> | undefined) =>
        key === 'list' ? [{ key: 'inner', params: { city: '$form.user.city' } }] : { params },
    } as unknown as I18nTranslator;
    const definition = { form: [heading('title', { key: 'list' })] };

    const { widget, errors } = startForm({ ...withOption, localization }, definition);
    expect(errors()).toEqual({});
    expect(widget('title').props.text[0].params).toHaveProperty('city', undefined);

    const { errors: errorsWithoutOption } = startForm(
      { ...withoutOption, localization },
      definition,
    );
    expect(errorsWithoutOption()).toMatchObject({ title: { code: 40 } });
  });

  it('holds for a new definition', () => {
    const { store, widget, errors } = startForm(withOption, { form: [heading('title', 'Hi')] });
    store.dispatch({ type: 'REPLACE_DEFINITION', payload: { formDef } });

    expect(errors()).toEqual({});
    expect(widget('text').props.text).toBe('City: .');
    expect(widget('name').disabled).toBe(true);
    expect(store.getState().currentStates).toEqual(['known']);
  });

  it('gives an error to a widget that calls a function that the host did not give', () => {
    const { errors } = startForm(withOption, {
      form: [heading('title', '{{ $fn.format($form.user.city) }}')],
    });

    expect(errors()).toMatchObject({ title: { code: 40 } });
    expect(errors()['title'].message).toContain('is not a function');
  });

  it('refuses a forbidden name', () => {
    const { errors } = startForm(withOption, {
      form: [heading('title', '{{ $form.user.constructor }}')],
    });

    expect(errors()).toMatchObject({ title: { code: 50 } });
  });
});
