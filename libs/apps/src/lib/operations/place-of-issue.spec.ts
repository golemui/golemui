import { describe, expect, it } from 'vitest';
import { newDocument } from './operations.spec.utils';
import { partsOfPointer } from './parse-pointer';
import { surfaceOfPlace, widgetNameAt } from './place-of-issue';

function nameAt(document: unknown, pointer: string): string | undefined {
  return widgetNameAt(document, partsOfPointer(pointer));
}

describe('surfaceOfPlace', () => {
  it('gives the page or the dialog of a place, with the prefix of a reference', () => {
    expect(surfaceOfPlace(['pages', 'customer'])).toEqual({ page: 'pages.customer' });
    expect(surfaceOfPlace(['pages', 'customer', 'body', '0'])).toEqual({ page: 'pages.customer' });
    expect(surfaceOfPlace(['dialogs', 'confirm', 'title'])).toEqual({ dialog: 'dialogs.confirm' });
  });

  it('gives nothing for a place outside a page and a dialog', () => {
    for (const parts of [[], ['pages'], ['dialogs'], ['app', 'pages'], ['sources', 'customer']]) {
      expect(surfaceOfPlace(parts)).toEqual({});
    }
  });
});

describe('widgetNameAt', () => {
  it.each([
    ['/pages/customers/body/0', 'title'],
    ['/pages/customers/body/0/props/text', 'title'],
    ['/pages/customer/body/1/type', 'buttons'],
    ['/pages/customer/body/1/children', 'buttons'],
    ['/pages/customer/body/1/children/1', 'save'],
    ['/pages/customer/body/1/children/1/on/click', 'save'],
    ['/pages/customer/body/2/props/template', 'phoneRow'],
    ['/pages/customer/body/2/props/template/type', 'phoneRow'],
    ['/dialogs/confirm/body/0/children/0/label', 'yes'],
  ])('gives the uid of the innermost widget of %s', (pointer, name) => {
    expect(nameAt(newDocument(), pointer)).toBe(name);
  });

  it.each([
    ['/pages/customer/body/0/props/hint', 'name'],
    ['/pages/customer/body/2/props', 'phones'],
    ['/pages/customer/body/2/props/other', 'phones'],
    ['/pages/customer/body/2/props/template/children/0/path', 'phones.items.number'],
  ])('gives the path of an input with no uid for %s', (pointer, name) => {
    expect(nameAt(newDocument(), pointer)).toBe(name);
  });

  it('gives nothing for a widget with no name, also when its parent has one', () => {
    expect(nameAt(newDocument(), '/pages/customer/body/1/children/0/props/text')).toBeUndefined();
  });

  it.each([
    '',
    '/pages',
    '/pages/customer',
    '/pages/customer/title',
    '/pages/customer/body',
    '/pages/customer/body/9',
    '/pages/other/body/0',
    '/app/body/0',
    '/handlers/save/0',
  ])('gives nothing for %j, which is in no widget', (pointer) => {
    expect(nameAt(newDocument(), pointer)).toBeUndefined();
  });

  it('gives the widget for a prop `template` of a type that has no rows', () => {
    const heading = { kind: 'display', type: 'heading', uid: 'title', props: { template: {} } };

    expect(
      nameAt({ pages: { a: { body: [heading] } } }, '/pages/a/body/0/props/template/uid'),
    ).toBe('title');
  });

  it('gives the widget around a child, a template or a parent of children with a wrong form', () => {
    const repeater = { type: 'repeater', uid: 'phones' };
    const grid = { type: 'grid', uid: 'row' };

    for (const [widget, pointer, name] of [
      [{ ...repeater, props: {} }, '/props/template', 'phones'],
      [repeater, '/props/template', 'phones'],
      [{ ...repeater, props: { template: null } }, '/props/template', 'phones'],
      [{ ...repeater, props: { template: ['x'] } }, '/props/template/0', 'phones'],
      [{ ...grid, children: ['text'] }, '/children/0', 'row'],
      [{ ...grid, children: 7 }, '/children/0', 'row'],
      [{ ...grid, children: [{ ...repeater, props: {} }] }, '/children/0/props/template', 'phones'],
    ] as const) {
      const document = { pages: { a: { body: [widget] } } };
      expect(nameAt(document, `/pages/a/body/0${pointer}`)).toBe(name);
    }
  });

  it('gives nothing for an object with a `uid` outside a body', () => {
    const document = { app: { a: { b: { c: { uid: 'x' } } } } };

    expect(nameAt(document, '/app/a/b/c')).toBeUndefined();
  });

  it('gives nothing for a widget that is an instance of a class', () => {
    class Widget {
      uid = 'title';
    }

    expect(nameAt({ pages: { a: { body: [new Widget()] } } }, '/pages/a/body/0')).toBeUndefined();
  });

  it('gives nothing for a widget with a wrong form', () => {
    for (const widget of [null, 'text', [], { uid: 7 }, { uid: '' }, { path: 'name' }]) {
      const document = { pages: { a: { body: [widget] } } };

      expect(nameAt(document, '/pages/a/body/0')).toBeUndefined();
      expect(nameAt(document, '/pages/a/body/0/children/0')).toBeUndefined();
    }
    for (const page of [null, 'text', {}, { body: 'text' }, { body: null }]) {
      expect(nameAt({ pages: { a: page } }, '/pages/a/body/0')).toBeUndefined();
    }
  });
});
