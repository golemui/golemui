import { describe, expect, it } from 'vitest';
import { nameWidgets } from '../../operations/name-widgets.js';
import type { AppDocument } from '../../format/app-document.js';
import { CATALOG } from '../testing/spec-catalog.js';
import { button, input, type Json, repeater, text } from '../testing/widgets.js';
import { compileSurface } from './compile-surface.js';

/** Compiles a page with the names that `nameWidgets` gives, as the runtime does. */
function compile(body: Json[], { states, hasLock = false }: Json = {}) {
  const document = nameWidgets({ pages: { page: { body } } } as unknown as AppDocument);
  return compileSurface({ states, body: document.pages['page'].body }, CATALOG, hasLock);
}

describe('compileSurface', () => {
  it('keeps the states in the order of the document', () => {
    // Core sorts the states by the number of their parts, so this order is not the one of core.
    const states = { 'register:adult': 'true', register: 'true', busy: 'false' };

    const { formDef } = compile([input('name')], { states });

    expect(Object.entries(formDef.states)).toEqual(Object.entries(states));
  });

  it('compiles a page with more states than a call can have arguments', () => {
    const states = Object.fromEntries(
      Array.from({ length: 200_000 }, (_, index) => [`s${index}`, 'false']),
    );

    expect(() => compile([input('name')], { states, hasLock: true })).not.toThrow();
  });

  it('writes the name of each widget as its uid', () => {
    const { formDef } = compile([
      input('email'),
      input('phone', { uid: 'mobile' }),
      { kind: 'layout', type: 'stack', children: [{ kind: 'display', type: 'text' }] },
      repeater('lines', [input('lines.items.price')]),
    ]);

    expect(formDef.form).toMatchObject([
      { uid: 'email', path: 'email' },
      { uid: 'mobile', path: 'phone' },
      { uid: 'stack_1', children: [{ uid: 'text_1' }] },
      {
        uid: 'lines',
        props: { template: { uid: 'linesRow', children: [{ uid: 'lines.items.price' }] } },
      },
    ]);
  });

  it('writes the event into each value of `on` and keeps the event and the name of each text', () => {
    const { formDef, events } = compile([
      button('save', { on: { click: 'handlers.save', 'click.busy': 'handlers.stop' } }),
      repeater('lines', [input('lines.items.price', { on: { blur: 'priceLeft' } })]),
    ]);

    expect(formDef.form).toMatchObject([
      { on: { click: 'click:handlers.save', 'click.busy': 'click.busy:handlers.stop' } },
      { props: { template: { children: [{ on: { blur: 'blur:priceLeft' } }] } } },
    ]);
    expect([...events]).toEqual([
      ['click:handlers.save', { event: 'click', name: 'handlers.save' }],
      ['click.busy:handlers.stop', { event: 'click', name: 'handlers.stop' }],
      ['blur:priceLeft', { event: 'blur', name: 'priceLeft' }],
    ]);
  });

  it('gives two texts to two pairs of a key and a name that would be one text', () => {
    const { formDef, events } = compile([
      button('first', { on: { 'click.a': 'b:c' } }),
      button('second', { on: { 'click.a:b': 'c' } }),
      button('third', { on: { 'click.a:b': 'c' } }),
    ]);

    const [first, second, third] = (formDef.form as Json[]).map(({ on }) => Object.values(on)[0]);
    expect(events.get(first as string)).toEqual({ event: 'click', name: 'b:c' });
    expect(events.get(second as string)).toEqual({ event: 'click', name: 'c' });
    expect(third).toBe(second);
    expect(events.size).toBe(2);
  });

  it('copies every other key and changes no expression', () => {
    const body = [
      text('total', '{{ $form.price * 2 }}', {
        include: { when: "$form.kind === 'full'" },
        'size.busy': 6,
      }),
      input('price', { validator: { type: 'number', maximum: '{{ $form.limit }}' } }),
    ];
    const before = structuredClone(body);

    const { formDef } = compile(body, { states: { busy: '$form.price > 3' } });

    expect(formDef.states).toEqual({ busy: '$form.price > 3' });
    expect(formDef.form).toEqual([before[0], { ...before[1], uid: 'price' }]);
    expect(body).toEqual(before);
  });

  it('keeps the other props of a repeater', () => {
    const { formDef } = compile([
      repeater('lines', [input('lines.items.a')], { props: { addLabel: 'Add' } }),
    ]);

    expect(formDef.form).toMatchObject([{ props: { addLabel: 'Add' } }]);
  });

  it('changes nothing in the document, also with a lock', () => {
    const body = [
      button('save', { on: { click: 'saved' } }),
      { kind: 'layout', type: 'stack', uid: 'group', children: [input('email')] },
      repeater('lines', [input('lines.items.a')]),
    ];
    const before = structuredClone(body);

    compileSurface({ body: body as Json }, CATALOG, true);

    expect(body).toEqual(before);
  });

  it('writes the path as the uid of an input whose `uid` is empty', () => {
    const { formDef, pointers } = compileSurface(
      { body: [input('a', { uid: '' })] },
      CATALOG,
      false,
    );

    expect(formDef.form).toMatchObject([{ uid: 'a' }]);
    expect([...pointers]).toEqual([['a', '/body/0']]);
  });

  it('gives the place of each widget in the document', () => {
    const { pointers } = compile([
      repeater('lines', [input('lines.items.price')]),
      { kind: 'layout', type: 'stack', uid: 'group', children: [input('email')] },
    ]);

    expect(Object.fromEntries(pointers)).toEqual({
      lines: '/body/0',
      linesRow: '/body/0/props/template',
      'lines.items.price': '/body/0/props/template/children/0',
      group: '/body/1',
      email: '/body/1/children/0',
    });
  });

  it('locks a page with no states, and gives the lock to no layout and no text', () => {
    const { formDef } = compile(
      [{ kind: 'layout', type: 'stack', uid: 'group', children: [text('t', 'x'), input('a')] }],
      { hasLock: true },
    );

    expect(formDef.states).toEqual({ $draft: '$draft.isFilled !== true' });
    expect(formDef.form).toEqual([
      {
        kind: 'layout',
        type: 'stack',
        uid: 'group',
        children: [text('t', 'x'), { ...input('a'), uid: 'a', 'readonly.$draft': true }],
      },
    ]);
  });

  it('locks each input with a state that has more parts than each state of the page', () => {
    const states = { a: 'true', 'a:b:c': 'true' };
    const body = [
      input('name', { 'readonly.a:b:c': false }),
      repeater('lines', [input('lines.items.price')]),
      button('save'),
    ];

    const { formDef, hasLock } = compile(body, { states, hasLock: true });

    const lock = '$draft:$draft:$draft:$draft';
    expect(hasLock).toBe(true);
    expect(Object.keys(formDef.states)).toEqual(['a', 'a:b:c', lock]);
    expect(formDef.form).toMatchObject([
      { 'readonly.a:b:c': false, [`readonly.${lock}`]: true },
      {
        [`readonly.${lock}`]: true,
        props: { template: { children: [{ [`readonly.${lock}`]: true }] } },
      },
      { uid: 'save' },
    ]);
    expect(formDef.form[2]).not.toHaveProperty(`readonly.${lock}`);
  });
});
