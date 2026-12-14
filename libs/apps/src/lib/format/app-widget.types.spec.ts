import { describe, expectTypeOf, it } from 'vitest';
import type {
  AppActionWidget,
  AppDisplayWidget,
  AppExclude,
  AppInclude,
  AppInputWidget,
  AppLabel,
  AppLayoutWidget,
  AppValidator,
  AppWidget,
  AppWidgetKind,
} from './app-widget';

/** Checks an object literal against `Widget`, with the check for keys that the type does not have. */
function acceptWidget<Widget extends AppWidget>(_widget: Widget): void {
  return undefined;
}

describe('the widgets of a page body', () => {
  it('has one type for each of the four kinds', () => {
    expectTypeOf<AppWidgetKind>().toEqualTypeOf<'input' | 'action' | 'display' | 'layout'>();
    expectTypeOf<AppWidget['kind']>().toEqualTypeOf<AppWidgetKind>();
    expectTypeOf<Extract<AppWidget, { kind: 'input' }>>().toEqualTypeOf<AppInputWidget>();
    expectTypeOf<Extract<AppWidget, { kind: 'action' }>>().toEqualTypeOf<AppActionWidget>();
    expectTypeOf<Extract<AppWidget, { kind: 'display' }>>().toEqualTypeOf<AppDisplayWidget>();
    expectTypeOf<Extract<AppWidget, { kind: 'layout' }>>().toEqualTypeOf<AppLayoutWidget>();
  });

  it('accepts an input with every key of an input', () => {
    acceptWidget<AppInputWidget>({
      kind: 'input',
      type: 'textinput',
      uid: 'vatNumber',
      path: 'vat',
      label: 'VAT number',
      size: 6,
      include: { in: ['business'] },
      exclude: { when: '$form.country === undefined' },
      disabled: { when: '$form.locked === true' },
      readonly: false,
      defaultValue: '',
      validator: { type: 'string', required: true, minLength: 4 },
      props: { hint: 'With the country code', placeholder: '{{ $form.country }}000000' },
      on: { change: 'handlers.checkVat' },
    });
  });

  it('accepts an action, a display and a layout with their keys', () => {
    acceptWidget<AppActionWidget>({
      kind: 'action',
      type: 'button',
      uid: 'save',
      actionType: 'submit',
      label: { key: 'customer.save', default: 'Save', params: { name: '$form.name' } },
      disabled: true,
      on: { click: 'handlers.saveCustomer' },
    });
    acceptWidget<AppDisplayWidget>({
      kind: 'display',
      type: 'typography',
      uid: 'title',
      props: { text: 'Customers', variant: 'h1' },
      on: { click: 'handlers.openHelp' },
    });
    acceptWidget<AppLayoutWidget>({
      kind: 'layout',
      type: 'grid',
      props: { direction: 'row' },
      children: [
        { kind: 'input', type: 'textinput', path: 'name' },
        { kind: 'layout', type: 'grid', children: [] },
      ],
    });
  });

  it('accepts a key with a state suffix on the keys that can change with a state', () => {
    acceptWidget<AppInputWidget>({
      kind: 'input',
      type: 'textinput',
      path: 'name',
      'label.business': 'Company name',
      'disabled.locked': true,
      'readonly.archived': { when: '$form.archived === true' },
      'validator.business': { type: 'string', required: true },
      'size.business': 12,
      props: { hint: 'Your name', 'hint.business': 'The legal name' },
    });
    acceptWidget<AppActionWidget>({
      kind: 'action',
      type: 'button',
      'label.business': 'Save company',
      'disabled.locked': true,
      'size.business': 4,
    });
    acceptWidget<AppDisplayWidget>({ kind: 'display', type: 'alert', 'size.business': 12 });
    acceptWidget<AppLayoutWidget>({
      kind: 'layout',
      type: 'grid',
      'size.business': 12,
      children: [],
    });
  });

  it('accepts a repeater whose row template is a layout widget', () => {
    const row: AppLayoutWidget = {
      kind: 'layout',
      type: 'grid',
      children: [{ kind: 'input', type: 'textinput', path: 'travellers.items.name' }],
    };
    acceptWidget<AppInputWidget>({
      kind: 'input',
      type: 'repeater',
      path: 'travellers',
      props: { addLabel: 'Add traveller', template: row },
    });
  });

  it('rejects a widget that misses one of its required keys', () => {
    // @ts-expect-error a widget needs the key `kind`
    acceptWidget<AppWidget>({ type: 'textinput', path: 'name' });
    // @ts-expect-error a widget needs the key `type`
    acceptWidget<AppInputWidget>({ kind: 'input', path: 'name' });
    // @ts-expect-error an input needs the key `path`
    acceptWidget<AppInputWidget>({ kind: 'input', type: 'textinput' });
    // @ts-expect-error a layout needs the key `children`
    acceptWidget<AppLayoutWidget>({ kind: 'layout', type: 'grid' });
  });

  it('rejects a key of another kind', () => {
    // @ts-expect-error a display has no key `label`
    acceptWidget<AppWidget>({ kind: 'display', type: 'typography', label: 'Customers' });
    // @ts-expect-error a display has no key `path`
    acceptWidget<AppWidget>({ kind: 'display', type: 'typography', path: 'name' });
    // @ts-expect-error an action has no key `readonly`
    acceptWidget<AppWidget>({ kind: 'action', type: 'button', readonly: true });
    // @ts-expect-error an action has no key `validator`
    acceptWidget<AppWidget>({ kind: 'action', type: 'button', validator: { type: 'string' } });
    // @ts-expect-error an input has no key `children`
    acceptWidget<AppWidget>({ kind: 'input', type: 'textinput', path: 'name', children: [] });
    acceptWidget<AppWidget>({
      kind: 'input',
      type: 'textinput',
      path: 'name',
      // @ts-expect-error an input has no key `actionType`
      actionType: 'submit',
    });
    // @ts-expect-error a layout has no key `disabled`
    acceptWidget<AppWidget>({ kind: 'layout', type: 'grid', children: [], disabled: true });
  });

  it('rejects an unknown key and a state suffix on a key that has none', () => {
    acceptWidget<AppWidget>({
      kind: 'input',
      type: 'textinput',
      path: 'name',
      // @ts-expect-error `placeholder` is a prop, not a key of the widget
      placeholder: 'Name',
    });
    acceptWidget<AppWidget>({
      kind: 'input',
      type: 'textinput',
      path: 'name',
      // @ts-expect-error `path` has no form with a state suffix
      'path.business': 'company',
    });
    // @ts-expect-error a display has no `label` with a state suffix
    acceptWidget<AppWidget>({ kind: 'display', type: 'typography', 'label.business': 'Company' });
    // @ts-expect-error an action has no `readonly` with a state suffix
    acceptWidget<AppWidget>({ kind: 'action', type: 'button', 'readonly.locked': true });
  });

  it('rejects a value of a wrong type', () => {
    // @ts-expect-error `kind` is one of the four kinds
    acceptWidget<AppWidget>({ kind: 'field', type: 'textinput', path: 'name' });
    // @ts-expect-error `uid` is a text
    acceptWidget<AppWidget>({ kind: 'display', type: 'alert', uid: 7 });
    // @ts-expect-error `size` is a number
    acceptWidget<AppWidget>({ kind: 'display', type: 'alert', size: '{{ $form.size }}' });
    // @ts-expect-error `disabled` is a boolean or a `when` rule
    acceptWidget<AppWidget>({ kind: 'action', type: 'button', disabled: '{{ $form.locked }}' });
    // @ts-expect-error a `when` rule needs the key `when`
    acceptWidget<AppWidget>({ kind: 'action', type: 'button', disabled: {} });
    // @ts-expect-error `actionType` is `button` or `submit`
    acceptWidget<AppWidget>({ kind: 'action', type: 'button', actionType: 'reset' });
    // @ts-expect-error the value of an event is a text
    acceptWidget<AppWidget>({ kind: 'action', type: 'button', on: { click: ['handlers.save'] } });
    // @ts-expect-error a value with a state suffix has the type of the key with no suffix
    acceptWidget<AppWidget>({ kind: 'action', type: 'button', 'disabled.locked': 'yes' });
    // @ts-expect-error a prop holds JSON or a widget, so it holds no function
    acceptWidget<AppWidget>({ kind: 'display', type: 'alert', props: { text: () => 'Saved' } });
    acceptWidget<AppInputWidget>({
      kind: 'input',
      type: 'textinput',
      path: 'name',
      // @ts-expect-error a default value is JSON, so it holds no function
      defaultValue: () => '',
    });
  });

  it('rejects a value of a wrong type in a key of an input or of an action', () => {
    // @ts-expect-error `type` is a text
    acceptWidget<AppWidget>({ kind: 'display', type: 7 });
    // @ts-expect-error `path` is a text
    acceptWidget<AppInputWidget>({ kind: 'input', type: 'textinput', path: 7 });
    acceptWidget<AppInputWidget>({
      kind: 'input',
      type: 'textinput',
      path: 'name',
      // @ts-expect-error a label is a text or a translation
      label: 7,
      // @ts-expect-error `disabled` is a boolean or a `when` rule
      disabled: 'yes',
      // @ts-expect-error `readonly` is a boolean or a `when` rule
      readonly: 'yes',
      // @ts-expect-error a validator is an object with a type, or one whole expression
      validator: { required: true },
    });
    // @ts-expect-error a label is a text or a translation
    acceptWidget<AppActionWidget>({ kind: 'action', type: 'button', label: 7 });
    // @ts-expect-error the expression of a `when` rule is a text
    acceptWidget<AppWidget>({ kind: 'action', type: 'button', disabled: { when: true } });
  });

  it('rejects a value of a wrong type in `include`, `exclude` and `children`', () => {
    // @ts-expect-error a state name in `in` is a text
    acceptWidget<AppWidget>({ kind: 'display', type: 'alert', include: { in: [7] } });
    // @ts-expect-error the expression of `when` is a text
    acceptWidget<AppWidget>({ kind: 'display', type: 'alert', include: { when: true } });
    // @ts-expect-error a state name in `from` is a text
    acceptWidget<AppWidget>({ kind: 'display', type: 'alert', exclude: { from: [7] } });
    // @ts-expect-error the expression of `when` is a text
    acceptWidget<AppWidget>({ kind: 'display', type: 'alert', exclude: { when: true } });
    // @ts-expect-error a child is a widget
    acceptWidget<AppLayoutWidget>({ kind: 'layout', type: 'grid', children: [7] });
  });

  it('gives a key with a state suffix the type of the key with no suffix', () => {
    acceptWidget<AppInputWidget>({
      kind: 'input',
      type: 'textinput',
      path: 'name',
      // @ts-expect-error a label is a text or a translation
      'label.business': 7,
      // @ts-expect-error `disabled` is a boolean or a `when` rule
      'disabled.business': 'yes',
      // @ts-expect-error `readonly` is a boolean or a `when` rule
      'readonly.business': 'yes',
      // @ts-expect-error a validator is an object with a type, or one whole expression
      'validator.business': { required: true },
      // @ts-expect-error `size` is a number
      'size.business': '6',
    });
    acceptWidget<AppActionWidget>({
      kind: 'action',
      type: 'button',
      // @ts-expect-error a label is a text or a translation
      'label.business': 7,
      // @ts-expect-error `disabled` is a boolean or a `when` rule
      'disabled.business': 'yes',
    });
  });

  it('accepts the two forms of `include` and of `exclude`', () => {
    acceptWidget<AppWidget>({ kind: 'display', type: 'alert', include: { in: ['business'] } });
    acceptWidget<AppWidget>({ kind: 'display', type: 'alert', include: { when: '$form.vip' } });
    acceptWidget<AppWidget>({ kind: 'display', type: 'alert', exclude: { from: ['business'] } });
    acceptWidget<AppWidget>({ kind: 'display', type: 'alert', exclude: { when: '$form.vip' } });
    // @ts-expect-error `include` names its states with `in`, and `exclude` with `from`
    acceptWidget<AppWidget>({ kind: 'display', type: 'alert', include: { from: ['business'] } });
    // @ts-expect-error `exclude` names its states with `from`, and `include` with `in`
    acceptWidget<AppWidget>({ kind: 'display', type: 'alert', exclude: { in: ['business'] } });
  });

  it('accepts both keys in `include` and in `exclude`, which the types cannot reject', () => {
    // A key of the type `never` would reject the second key. TypeScript reads such a key as
    // `undefined`, and then a widget is not a JSON value.
    acceptWidget<AppWidget>({
      kind: 'display',
      type: 'alert',
      include: { in: ['a'], when: 'true' },
    });
    acceptWidget<AppWidget>({
      kind: 'display',
      type: 'alert',
      exclude: { from: ['a'], when: 'true' },
    });
  });

  it('rejects a third key and a wrong type of the second key in `include` and `exclude`', () => {
    acceptWidget<AppWidget>({
      kind: 'display',
      type: 'alert',
      // @ts-expect-error `include` has the keys `in` and `when`, and no other key
      include: { in: ['a'], states: ['b'] },
    });
    acceptWidget<AppWidget>({
      kind: 'display',
      type: 'alert',
      // @ts-expect-error `when` is the text of an expression, also beside `in`
      include: { in: ['a'], when: 5 },
    });
    acceptWidget<AppWidget>({
      kind: 'display',
      type: 'alert',
      // @ts-expect-error `exclude` has the keys `from` and `when`, and no other key
      exclude: { from: ['a'], states: ['b'] },
    });
    acceptWidget<AppWidget>({
      kind: 'display',
      type: 'alert',
      // @ts-expect-error the states of `exclude` are a list of names, also beside `when`
      exclude: { from: 'a', when: 'true' },
    });
  });

  it('narrows `include` and `exclude` to one form with the `in` operator', () => {
    const statesOfInclude = (include: AppInclude): string[] => {
      if ('in' in include) {
        expectTypeOf(include).toEqualTypeOf<{ in: string[] }>();
        return include.in;
      }
      expectTypeOf(include).toEqualTypeOf<{ when: string }>();
      return [];
    };
    const statesOfExclude = (exclude: AppExclude): string[] => {
      if ('from' in exclude) {
        expectTypeOf(exclude).toEqualTypeOf<{ from: string[] }>();
        return exclude.from;
      }
      expectTypeOf(exclude).toEqualTypeOf<{ when: string }>();
      return [];
    };
    expectTypeOf(statesOfInclude).returns.toEqualTypeOf<string[]>();
    expectTypeOf(statesOfExclude).returns.toEqualTypeOf<string[]>();
  });

  it('accepts a label as a text or as a translation with a key', () => {
    expectTypeOf<'Name'>().toExtend<AppLabel>();
    expectTypeOf<{ key: 'customer.name' }>().toExtend<AppLabel>();
    expectTypeOf<{
      key: string;
      default: string;
      params: { count: number };
    }>().toExtend<AppLabel>();
    expectTypeOf<{ default: 'Name' }>().not.toExtend<AppLabel>();
    expectTypeOf<{ key: 'customer.name'; params: 'name' }>().not.toExtend<AppLabel>();
    expectTypeOf<{ key: 7 }>().not.toExtend<AppLabel>();
    expectTypeOf<{ key: 'customer.name'; default: 7 }>().not.toExtend<AppLabel>();
    expectTypeOf<{
      key: 'customer.name';
      params: { count: () => number };
    }>().not.toExtend<AppLabel>();
  });

  it('accepts a validator as an object with a type or as one whole expression', () => {
    expectTypeOf<{ type: 'string'; required: true }>().toExtend<AppValidator>();
    expectTypeOf<{ type: 'custom'; vat: { country: 'ES' } }>().toExtend<AppValidator>();
    expectTypeOf<'{{ $form.rules }}'>().toExtend<AppValidator>();
    expectTypeOf<{ required: true }>().not.toExtend<AppValidator>();
    expectTypeOf<'required'>().not.toExtend<AppValidator>();
    expectTypeOf<'Rules: {{ $form.rules }}'>().not.toExtend<AppValidator>();
  });
});
