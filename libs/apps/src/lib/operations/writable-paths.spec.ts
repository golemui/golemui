import { describe, expect, it } from 'vitest';
import { partsOfPointer } from './parse-pointer';
import { refusalOfPath } from './writable-paths';

const FORBIDDEN_NAMES = ['__proto__', 'constructor', 'prototype'];

describe('refusalOfPath', () => {
  it.each([
    '/start',
    '/app',
    '/app/filter',
    '/app/body/0',
    '/app/pages/body/0',
    '/app/$schema',
    '/app/formatVersion',
    '/pages',
    '/pages/customer',
    '/pages/customer/body',
    '/pages/body/title',
    '/pages/customer/uses/0',
    '/dialogs/confirm/body',
    '/sources/body/args/body/0',
    '/$schema/x',
    '/app/__proto',
    '/app/toString',
    '/app/Constructor',
  ])('lets an operation write %s', (pointer) => {
    expect(refusalOfPath(partsOfPointer(pointer), 'write')).toBeUndefined();
  });

  it.each([
    ['', 'the whole document'],
    ['/$schema', '"/$schema"'],
    ['/formatVersion', '"/formatVersion"'],
    ['/pages/customer/body/0', 'the page "customer"'],
    ['/pages/customer/body/-', 'the page "customer"'],
    ['/pages/customer/body/1/children/0/label', 'the page "customer"'],
    ['/dialogs/confirm/body/0', 'the dialog "confirm"'],
  ])('lets a `test` read %j, and no operation with a path write it', (pointer, words) => {
    expect(refusalOfPath(partsOfPointer(pointer), 'read')).toBeUndefined();
    expect(refusalOfPath(partsOfPointer(pointer), 'write')).toContain(words);
  });

  it.each(
    FORBIDDEN_NAMES.flatMap((name) => [
      `/${name}`,
      `/app/${name}`,
      `/app/${name}/polluted`,
      `/pages/customer/body/0/${name}`,
    ]),
  )('lets no operation read or write %s', (pointer) => {
    const parts = partsOfPointer(pointer);

    expect(refusalOfPath(parts, 'read')).toContain('Use another key.');
    expect(refusalOfPath(parts, 'write')).toBe(refusalOfPath(parts, 'read'));
  });

  it('says what to use instead of a place below a body', () => {
    expect(refusalOfPath(partsOfPointer('/pages/customer/body/0/label'), 'write')).toBe(
      'No operation with a path writes, moves or copies a part of a "body", because a wrong ' +
        'position names another widget. Use "upsertWidget", "removeWidget" or "setProps" with the ' +
        'name of the widget, or the whole "body" of the page "customer".',
    );
  });

  it('quotes at most 40 characters of a long id, and all of a shorter one', () => {
    const refusalFor = (id: string) => refusalOfPath(['pages', id, 'body', '0'], 'write');

    expect(refusalFor('x'.repeat(1_000))?.length).toBeLessThan(330);
    expect(refusalFor('x'.repeat(40))).toContain(`"${'x'.repeat(40)}"`);
  });
});
