import { describe, expect, it } from 'vitest';
import { isReplacedByAdd } from './existing-target';

const EMPTY_PAGE = { path: '/', body: [] };

describe('isReplacedByAdd', () => {
  it('is true for a page whose body is an empty list', () => {
    expect(isReplacedByAdd(['pages', 'home'], EMPTY_PAGE)).toBe(true);
    expect(isReplacedByAdd(['pages', 'home'], { ...EMPTY_PAGE, title: 'Home' })).toBe(true);
  });

  it('is false for a page with one widget or more', () => {
    expect(isReplacedByAdd(['pages', 'home'], { path: '/', body: [{}] })).toBe(false);
  });

  it.each([
    ['no body', { path: '/' }],
    ['a body that is `null`', { path: '/', body: null }],
    ['a body that is an empty text', { path: '/', body: '' }],
    ['a body that is an empty object', { path: '/', body: {} }],
    [
      'a body that the page inherits',
      Object.create(Object.assign(Object.create(null), { body: [] })),
    ],
  ])('is false for a page with %s', (_name, page) => {
    expect(isReplacedByAdd(['pages', 'home'], page)).toBe(false);
  });

  it.each([[null], ['text'], [0], [[]], [{}]])('is false for the page %j', (page) => {
    expect(isReplacedByAdd(['pages', 'home'], page)).toBe(false);
  });

  it('is false for a page that is an instance of a class', () => {
    class Page {
      body: unknown[] = [];
    }

    expect(isReplacedByAdd(['pages', 'home'], new Page())).toBe(false);
  });

  it('is false for each other place, also when its value looks like an empty page', () => {
    expect(isReplacedByAdd(['dialogs', 'home'], EMPTY_PAGE)).toBe(false);
    expect(isReplacedByAdd(['app', 'home'], EMPTY_PAGE)).toBe(false);
    expect(isReplacedByAdd(['pages'], EMPTY_PAGE)).toBe(false);
    expect(isReplacedByAdd(['pages', 'home', 'body'], EMPTY_PAGE)).toBe(false);
    expect(isReplacedByAdd(['app', 'pages', 'home'], EMPTY_PAGE)).toBe(false);
    expect(isReplacedByAdd([], EMPTY_PAGE)).toBe(false);
  });

  it('is false for an empty map', () => {
    expect(isReplacedByAdd(['sources'], {})).toBe(false);
    expect(isReplacedByAdd(['pages'], {})).toBe(false);
  });
});
