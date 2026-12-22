import { beforeAll, describe, expect, it } from 'vitest';
import { enableDevMode } from './dev-mode';
import { assertNoPropCollisions } from './assert-no-prop-collisions';

const widgetBase = {
  uid: '',
  kind: 'input',
  type: 'dropdown',
  path: 'some-path',
  label: '',
  props: {},
  validator: {},
};

describe('assertNoPropCollisions — dev mode OFF (default)', () => {
  it('does not throw for typical widget props', () => {
    const props = { itemHeight: 30, hint: 'Pick one', items: [1, 2, 3] };
    expect(() => assertNoPropCollisions('dropdown-widget', props, widgetBase)).not.toThrow();
  });

  it('does not throw when props is undefined', () => {
    expect(() => assertNoPropCollisions('dropdown-widget', undefined, widgetBase)).not.toThrow();
  });

  it('does not throw when props is empty', () => {
    expect(() => assertNoPropCollisions('dropdown-widget', {}, widgetBase)).not.toThrow();
  });

  it('does not throw even when props.uid collides', () => {
    expect(() =>
      assertNoPropCollisions('dropdown-widget', { uid: 'my-uid' }, widgetBase),
    ).not.toThrow();
  });

  it('does not throw even when a prop has the name of a field of the engine', () => {
    expect(() =>
      assertNoPropCollisions('dropdown-widget', { value: 'x' }, widgetBase, 'input'),
    ).not.toThrow();
  });

  it('does not throw even when multiple props collide', () => {
    expect(() =>
      assertNoPropCollisions('dropdown-widget', { uid: 'x', kind: 'action' }, widgetBase),
    ).not.toThrow();
  });
});

describe('assertNoPropCollisions — dev mode ON', () => {
  beforeAll(() => enableDevMode());

  it('does not throw for typical widget props', () => {
    const props = { itemHeight: 30, hint: 'Pick one', items: [1, 2, 3] };
    expect(() => assertNoPropCollisions('dropdown-widget', props, widgetBase)).not.toThrow();
  });

  it('does not throw when props is undefined', () => {
    expect(() => assertNoPropCollisions('dropdown-widget', undefined, widgetBase)).not.toThrow();
  });

  it('does not throw when props is empty', () => {
    expect(() => assertNoPropCollisions('dropdown-widget', {}, widgetBase)).not.toThrow();
  });

  it('throws when props.uid collides with widget uid', () => {
    expect(() =>
      assertNoPropCollisions('dropdown-widget', { uid: 'my-uid' }, widgetBase),
    ).toThrow();
  });

  it('throws when props.kind collides with widget kind', () => {
    expect(() =>
      assertNoPropCollisions('dropdown-widget', { kind: 'action' }, widgetBase),
    ).toThrow();
  });

  it('throws when props.type collides with widget type', () => {
    expect(() =>
      assertNoPropCollisions('dropdown-widget', { type: 'textinput' }, widgetBase),
    ).toThrow();
  });

  it('throws when multiple props collide with widget fields', () => {
    expect(() =>
      assertNoPropCollisions(
        'dropdown-widget',
        { uid: 'x', kind: 'action', itemHeight: 30 },
        widgetBase,
      ),
    ).toThrow();
  });

  it('includes the widget uid in the error message', () => {
    expect(() => assertNoPropCollisions('dropdown-widget', { uid: '' }, widgetBase)).toThrow(
      'dropdown-widget',
    );
  });

  it('includes all colliding key names in the error message', () => {
    expect(() => assertNoPropCollisions('w', { uid: '', kind: 'action' }, widgetBase)).toThrow(
      /uid.*kind|kind.*uid/,
    );
  });

  it('does not throw for non-colliding mixed props', () => {
    const props = {
      height: 150,
      itemHeight: 60,
      valueField: 'value',
      itemRenderer: 'complexListItemRenderer',
      items: [{ value: 'one' }],
    };
    expect(() => assertNoPropCollisions('complex-dropdown', props, widgetBase)).not.toThrow();
  });

  it.each(['value', 'errors', 'touched', 'rows'])(
    'throws for a prop %s of an input, a field of the engine',
    (name) => {
      expect(() => assertNoPropCollisions('my-input', { [name]: 1 }, widgetBase, 'input')).toThrow(
        name,
      );
    },
  );

  it('throws for a prop children of a layout', () => {
    const layoutBase = { uid: '', kind: 'layout', type: 'card' };
    expect(() =>
      assertNoPropCollisions('my-layout', { children: [] }, layoutBase, 'layout'),
    ).toThrow('children');
  });

  it('throws for a prop invalid of an action', () => {
    const actionBase = { uid: '', kind: 'action', type: 'button' };
    expect(() =>
      assertNoPropCollisions('my-action', { invalid: true }, actionBase, 'action'),
    ).toThrow('invalid');
  });

  it('accepts the props rows and value of a display, which gets no field of the engine', () => {
    const displayBase = { uid: '', kind: 'display', type: 'table' };
    expect(() =>
      assertNoPropCollisions('my-table', { rows: [], value: 40 }, displayBase, 'display'),
    ).not.toThrow();
  });

  it('accepts a prop children of an input and a prop rows of a layout', () => {
    expect(() =>
      assertNoPropCollisions('my-input', { children: [] }, widgetBase, 'input'),
    ).not.toThrow();
    expect(() =>
      assertNoPropCollisions('my-layout', { rows: 2 }, { uid: '' }, 'layout'),
    ).not.toThrow();
  });

  it('gives no field of the engine to a kind that it does not know', () => {
    expect(() => assertNoPropCollisions('w', { value: 1 }, {}, 'toString')).not.toThrow();
  });
});
