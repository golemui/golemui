import { describe, expect, it } from 'vitest';
import type { AppWidgetOperation } from './app-operation';
import { applyWidgetOperation } from './apply-widget';
import type { Json } from './operations.spec.utils';
import { deepFreeze } from './operations.spec.utils';
import { newWorkingCopy } from './working-copy';

describe('the places that an operation on a widget visits', () => {
  const headings = (count: number, type = 'heading'): Json[] =>
    Array.from({ length: count }, (_item, index) => ({ kind: 'display', type, uid: `h${index}` }));

  /** The places of a batch on a page with a number of widgets. */
  function placesOfWidgetBatch(body: Json[], operations: AppWidgetOperation[]): number {
    const copy = newWorkingCopy(deepFreeze({ pages: { a: { body } } }));
    for (const operation of operations) {
      applyWidgetOperation(copy, structuredClone(operation));
    }
    return copy.work.placeCount;
  }

  const page = 'pages.a';
  // The path of a widget of the body has 4 parts, and the path of its props has 5.
  const partsOfWidget = 4;
  const partsOfProps = 5;

  it('are each widget of the page, one time for all names of the operation', () => {
    for (const count of [50, 1_000]) {
      const body = headings(count);
      expect(placesOfWidgetBatch(body, [{ op: 'removeWidget', page, uid: `h${count - 1}` }])).toBe(
        count + partsOfWidget,
      );
      const widget = { kind: 'display', type: 'heading', uid: 'new' } as const;
      expect(
        placesOfWidgetBatch(body, [{ op: 'upsertWidget', page, widget, after: `h${count - 1}` }]),
      ).toBe(count + partsOfWidget);
    }
  });

  it('are also each widget inside a layout, inside a row template and inside the operation', () => {
    const box: Json = { kind: 'layout', type: 'grid', uid: 'box', children: headings(10) };
    const list: Json = { kind: 'input', type: 'repeater', path: 'list', props: { template: box } };

    expect(placesOfWidgetBatch([list], [{ op: 'removeWidget', page, uid: 'list' }])).toBe(
      12 + partsOfWidget,
    );
    // Each widget inside the operation has the path `children` and a position.
    expect(placesOfWidgetBatch([], [{ op: 'upsertWidget', page, widget: box }])).toBe(10 + 10 * 2);
  });

  it('are each item that moves in the list of the siblings', () => {
    const widget = { kind: 'display', type: 'heading', uid: 'new' } as const;

    expect(
      placesOfWidgetBatch(headings(100), [{ op: 'upsertWidget', page, widget, before: 'h0' }]),
    ).toBe(100 + partsOfWidget + 100);
    expect(placesOfWidgetBatch(headings(100), [{ op: 'removeWidget', page, uid: 'h0' }])).toBe(
      100 + partsOfWidget + 99,
    );
  });

  it('are the props of a `setProps`, and not the other props of the widget', () => {
    const props = Object.fromEntries(Array.from({ length: 500 }, (_item, key) => [`p${key}`, 1]));
    const body = [{ ...headings(1)[0], props }];

    expect(
      placesOfWidgetBatch(body, [{ op: 'setProps', page, uid: 'h0', props: { text: 'x', p0: 2 } }]),
    ).toBe(1 + partsOfWidget + 2 * (partsOfProps + 1));
  });

  it('are not the children that a layout keeps, except for the search', () => {
    const box = (children: Json[]): Json => ({
      kind: 'layout',
      type: 'grid',
      uid: 'box',
      children,
    });
    const upsert: Json = {
      op: 'upsertWidget',
      page,
      widget: { kind: 'layout', type: 'grid', uid: 'box', label: 'A' },
    };
    const largeText = headings(10, 'x'.repeat(100_000));

    // The new widget has one more key, `label`. The comparison stops at the first key that differs.
    const placesWithout = placesOfWidgetBatch([box([])], [upsert]);
    expect(placesOfWidgetBatch([box(headings(10))], [upsert])).toBe(placesWithout + 10);
    expect(placesOfWidgetBatch([box(largeText)], [upsert])).toBe(placesWithout + 10);
  });

  it('are the keys of the old widget, two times for a layout that keeps its children', () => {
    const upsert: Json = {
      op: 'upsertWidget',
      page,
      widget: { kind: 'layout', type: 'grid', uid: 'box' },
    };
    const boxWithKeys = (count: number): Json => ({
      ...upsert['widget'],
      ...Object.fromEntries(Array.from({ length: count }, (_item, key) => [`k${key}`, 1])),
      children: [],
    });

    // One time for the place of the key `children`, and one time for the comparison of the widgets.
    const placesWithout = placesOfWidgetBatch([boxWithKeys(0)], [upsert]);
    expect(placesOfWidgetBatch([boxWithKeys(500)], [upsert])).toBe(placesWithout + 2 * 500);
  });

  it('have the characters of the reference of the page', () => {
    const id = 'x'.repeat(25_600);
    const copy = newWorkingCopy(deepFreeze({ pages: { [id]: { body: headings(2) } } }));

    applyWidgetOperation(copy, { op: 'removeWidget', page: `pages.${id}`, uid: 'h1' });
    expect(copy.work.placeCount).toBe(100 + 2 + partsOfWidget);
  });

  it('have the characters of each name of the operation', () => {
    const uid = 'x'.repeat(25_600);
    const body = [{ kind: 'display', type: 'heading', uid }];

    expect(placesOfWidgetBatch(body, [{ op: 'removeWidget', page, uid }])).toBe(
      100 + 1 + partsOfWidget,
    );
    const widget = { kind: 'display', type: 'heading', uid: 'new' } as const;
    expect(placesOfWidgetBatch(body, [{ op: 'upsertWidget', page, widget, after: uid }])).toBe(
      100 + 1 + partsOfWidget,
    );
  });
});
