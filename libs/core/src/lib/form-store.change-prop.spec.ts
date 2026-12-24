import { describe, expect, it, vi } from 'vitest';
import { createFormStore } from './form-store';
import { type ChangeProp } from './form-store-options';
import { type ValidatorFn } from './form-validator';
import { identityTranslator } from './i18n';
import { instancesByUid } from './instances/instances-by-uid';

/**
 * The store option `changeProp`, for each place that a value of a prop comes from.
 *
 * Run: npx vitest run --config libs/core/vite.config.ts src/lib/form-store.change-prop.spec.ts
 */

// -----------------------------------------------------------------------------
// Test helpers
// -----------------------------------------------------------------------------

const acceptEveryValue: ValidatorFn<any> = () => ({
  '~standard': { version: 1, vendor: 'test', validate: (value) => ({ value }) },
});

const startForm = (changeProp: ChangeProp | undefined, formDef: any, data: any = {}) => {
  const store = createFormStore(
    [],
    acceptEveryValue,
    'eager',
    identityTranslator(),
    {},
    'strict',
    undefined,
    { changeProp },
  );
  store.dispatch({ type: 'INITIALIZE', payload: { formName: 'test', formDef } });
  store.dispatch({ type: 'SET_DATA', payload: { data } });
  const widget = (uid: string): any =>
    instancesByUid(store.getState().instances).get(uid)?.calculated?.current;
  return { store, widget };
};

const link = (uid: string, props: any) => ({ uid, kind: 'action', type: 'link', ...props });

const belowBase: ChangeProp = (widgetType, propName, value) =>
  widgetType === 'link' && propName === 'href' ? `/crm${value}` : value;

// -----------------------------------------------------------------------------
// Specs
// -----------------------------------------------------------------------------

describe('the option changeProp', () => {
  it('changes a fixed value, a computed one, the one of a state and the one of a row', () => {
    const formDef = {
      states: { open: '$form.id > 1' },
      form: [
        link('fixed', { props: { href: '/a', label: '/a' } }),
        link('computed', { props: { href: '{{ $form.path }}' } }),
        link('text', { props: { href: '/orders/{{ $form.id }}' } }),
        link('state', { props: { href: '/closed', 'href.open': '/open' } }),
        {
          uid: 'rows',
          kind: 'input',
          type: 'repeater',
          path: 'rows',
          props: {
            template: {
              uid: 'row',
              kind: 'layout',
              type: 'flex',
              children: [link('inRow', { props: { href: '/row/{{ $item.id }}' } })],
            },
          },
        },
        { uid: 'button', kind: 'action', type: 'button', props: { href: '/a' } },
      ],
    };
    const { widget } = startForm(belowBase, formDef, { path: '/b', id: 2, rows: [{ id: 7 }] });

    expect(widget('fixed').props).toEqual({ href: '/crm/a', label: '/a' });
    expect(widget('computed').props.href).toBe('/crm/b');
    expect(widget('text').props.href).toBe('/crm/orders/2');
    expect(widget('state').props.href).toBe('/crm/open');
    expect(widget('inRow[0]').props.href).toBe('/crm/row/7');
    expect(widget('button').props.href).toBe('/a');
  });

  it('changes the value of an override, and the next computed value too', () => {
    const { store, widget } = startForm(
      belowBase,
      { form: [link('target', { props: { href: '{{ $form.path }}', label: 'Go' } })] },
      { path: '/a' },
    );

    store.dispatch({
      type: 'OVERRIDE_WIDGET_PROP',
      payload: { uid: 'target', prop: 'label', value: 'Go on' },
    });
    store.dispatch({ type: 'SET_WIDGET_DATA', payload: { path: 'path', data: '/b' } });
    expect(widget('target').props).toEqual({ href: '/crm/b', label: 'Go on' });

    store.dispatch({
      type: 'OVERRIDE_WIDGET_PROP',
      payload: { uid: 'target', prop: 'href', value: '/c' },
    });
    expect(widget('target').props.href).toBe('/crm/c');
  });

  it('gets the type of the widget, the name with no state suffix and the computed value', () => {
    const changeProp = vi.fn<ChangeProp>((_widgetType, _propName, value) => value);

    startForm(
      changeProp,
      {
        states: { open: '$form.id > 1' },
        form: [link('target', { label: 'Go', props: { 'href.open': '/{{ $form.id }}' } })],
      },
      { id: 4 },
    );

    expect(changeProp).toHaveBeenLastCalledWith('link', 'href', '/4', 'target');
    expect(changeProp.mock.calls.some(([, name]) => name !== 'href')).toBe(false);
  });

  it('gets the uid of a widget in a row with the index of the row', () => {
    const changeProp = vi.fn<ChangeProp>((_widgetType, _propName, value) => value);
    const template = {
      uid: 'row',
      kind: 'layout',
      type: 'flex',
      children: [link('photo', { props: { href: '/{{ $item.id }}' } })],
    };

    startForm(
      changeProp,
      {
        form: [{ uid: 'rows', kind: 'input', type: 'repeater', path: 'rows', props: { template } }],
      },
      { rows: [{ id: 1 }, { id: 2 }] },
    );

    const linkCalls = changeProp.mock.calls.filter(([widgetType]) => widgetType === 'link');
    expect(linkCalls).toContainEqual(['link', 'href', '/1', 'photo[0]']);
    expect(linkCalls).toContainEqual(['link', 'href', '/2', 'photo[1]']);
  });

  it('keeps the object of a widget while the changed value is equal', () => {
    const { store, widget } = startForm(
      (_widgetType, _propName, value) => ({ address: value }),
      { form: [link('target', { props: { href: '{{ $form.path }}' } })] },
      { path: '/a' },
    );
    const before = widget('target');

    store.dispatch({ type: 'SET_WIDGET_DATA', payload: { path: 'other', data: 1 } });
    expect(widget('target')).toBe(before);

    store.dispatch({ type: 'SET_WIDGET_DATA', payload: { path: 'path', data: '/b' } });
    expect(widget('target').props.href).toEqual({ address: '/b' });
  });

  it('works in a language change', () => {
    let start = '/en';
    const { store, widget } = startForm((_widgetType, _propName, value) => `${start}${value}`, {
      form: [link('target', { props: { href: '/a' } })],
    });

    start = '/es';
    store.dispatch({ type: 'SET_LANGUAGE', payload: { lang: 'es' } });

    expect(widget('target').props.href).toBe('/es/a');
  });

  it('gives the widget an error when the function throws, and shows the other widgets', () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const { store, widget } = startForm(
      (_widgetType, _propName, value) => {
        if (value === '/bad') {
          throw new Error('No address');
        }
        return value;
      },
      {
        form: [
          link('bad', { props: { href: '/bad' } }),
          link('good', { props: { href: '/good' } }),
        ],
      },
    );

    expect(Object.keys(store.getState().instances.errors ?? {})).toEqual(['bad']);
    expect(widget('good').props.href).toBe('/good');
    vi.restoreAllMocks();
  });

  it('keeps each value with no option', () => {
    const { widget } = startForm(undefined, {
      form: [link('target', { props: { href: '/a' } })],
    });

    expect(widget('target').props.href).toBe('/a');
  });
});
