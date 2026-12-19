import { describe, expect, it } from 'vitest';
import { namesForHint, surfaceWords } from './validation';

describe('namesForHint', () => {
  it('gives each name one time, in the order of the names', () => {
    expect(namesForHint(['title', 'name', 'title'])).toEqual(['title', 'name']);
  });

  it('gives no name that is too long for a hint', () => {
    const longest = 'a'.repeat(42);

    expect(namesForHint(['title', longest, `${longest}a`])).toEqual(['title', longest]);
  });

  it('gives no name for more than 500 different names', () => {
    const names = Array.from({ length: 500 }, (_unused, index) => `name${index}`);

    expect(namesForHint([...names, ...names])).toEqual(names);
    expect(namesForHint([...names, 'title'])).toEqual([]);
  });
});

describe('surfaceWords', () => {
  it('names a page and a dialog with the id, and one page body with no id', () => {
    expect(surfaceWords({ pointer: '/pages/home', kind: 'page', id: 'home' })).toBe('page "home"');
    expect(surfaceWords({ pointer: '/dialogs/ask', kind: 'dialog', id: 'ask' })).toBe(
      'dialog "ask"',
    );
    expect(surfaceWords({ pointer: '', kind: 'pageBody', id: '' })).toBe('the page body');
  });
});
