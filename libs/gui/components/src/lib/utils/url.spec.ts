import { describe, expect, it } from 'vitest';
import { safeHref } from './url';

describe('safeHref', () => {
  it.each([
    'https://example.com/',
    'http://example.com/',
    'mailto:ada@example.com',
    'tel:+34600000000',
    '/customers/42',
    '?page=2',
    '#notes',
    '//example.com/a',
  ])('gives the address %j back', (href) => {
    expect(safeHref(href)).toBe(href);
  });

  it.each([
    undefined,
    '',
    'javascript:alert(1)',
    ' java\nscript:alert(1)',
    'data:text/html,<p>Text</p>',
    'https://[',
  ])('gives no address for %j', (href) => {
    expect(safeHref(href)).toBeUndefined();
  });

  it('reads the text of an object one time, so that the checked text is the result', () => {
    const texts = ['https://example.com/', 'javascript:alert(1)'];
    const changing = { toString: () => texts.shift() ?? 'javascript:alert(2)' };

    const href = safeHref(changing as unknown as string);

    expect(href).toBe('https://example.com/');
    expect(texts).toHaveLength(1);
  });

  it('gives no address for an object whose text throws', () => {
    const broken = {
      toString() {
        throw new Error('No text');
      },
    };

    expect(safeHref(broken as unknown as string)).toBeUndefined();
  });
});
