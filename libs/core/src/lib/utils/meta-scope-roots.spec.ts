import { describe, expect, it } from 'vitest';
import { SCOPE_ROOTS } from './check-expression';
import { metaScopeRootsIssue, readMetaScopeRoots } from './meta-scope-roots';

/**
 * Run: npx vitest run --config libs/core/vite.config.ts src/lib/utils/meta-scope-roots.spec.ts
 */

const notAListMessage = 'metaScopeRoots must be an array of names, for example ["route"].';

const plainNameMessage = (name: string): string =>
  `metaScopeRoots has the name "${name}", which is not a plain name. A name has only the letters a to z and A to Z, digits and "_", and it does not start with a digit. Write "route" for the scope value $route.`;

const scopeValueMessage = (name: string): string =>
  `metaScopeRoots has the name "${name}", but $${name} is already a scope value of the form. Choose another name.`;

describe('metaScopeRootsIssue', () => {
  it.each([
    ['undefined', undefined],
    ['null', null],
    ['an empty list', []],
    ['one name', ['route']],
    ['a repeated name', ['route', 'route']],
    ['indexes', ['indexes']],
    ['constructor', ['constructor']],
  ])('accepts %s', (_label, metaScopeRoots) => {
    expect(metaScopeRootsIssue(metaScopeRoots)).toBeUndefined();
  });

  it('refuses a value that is not a list of strings', () => {
    expect(metaScopeRootsIssue('route')).toBe(notAListMessage);
    expect(metaScopeRootsIssue(['route', 42])).toBe(notAListMessage);
  });

  it('refuses a name that is not a plain name', () => {
    expect(metaScopeRootsIssue(['$route'])).toBe(plainNameMessage('$route'));
  });

  it('refuses a name of a scope value of the form', () => {
    expect(metaScopeRootsIssue(['form'])).toBe(scopeValueMessage('form'));
  });

  it('returns the message of the first item that is not valid', () => {
    expect(metaScopeRootsIssue(['route', 'my-route', 'fn'])).toBe(plainNameMessage('my-route'));
    expect(metaScopeRootsIssue(['route', 'fn', 'my-route'])).toBe(scopeValueMessage('fn'));
    expect(metaScopeRootsIssue(['route', 'fn', 42])).toBe(scopeValueMessage('fn'));
  });

  // This spec fails when a new scope value of core is added to one place only.
  it.each([...SCOPE_ROOTS])('refuses each scope value of the expression check: %s', (root) => {
    const name = root.slice(1);

    expect(metaScopeRootsIssue([name])).toBe(scopeValueMessage(name));
  });
});

describe('readMetaScopeRoots', () => {
  it('gives each name one time, in the order of the list', () => {
    expect(readMetaScopeRoots(['user', 'route', 'user'])).toStrictEqual({
      names: ['user', 'route'],
      issue: undefined,
    });
  });

  it('gives no name for undefined, for null and for a list that is not valid', () => {
    expect(readMetaScopeRoots(undefined)).toStrictEqual({ names: [], issue: undefined });
    expect(readMetaScopeRoots(null)).toStrictEqual({ names: [], issue: undefined });
    expect(readMetaScopeRoots(['user', 'fn'])).toStrictEqual({
      names: [],
      issue: scopeValueMessage('fn'),
    });
    expect(readMetaScopeRoots(7)).toStrictEqual({ names: [], issue: notAListMessage });
  });

  it('reads each item one time, so the names are the names that the check accepted', () => {
    let reads = 0;
    const list: string[] = [];
    Object.defineProperty(list, 0, {
      enumerable: true,
      get: () => {
        reads += 1;
        return reads === 1 ? 'route' : 'fn';
      },
    });

    expect(readMetaScopeRoots(list)).toStrictEqual({ names: ['route'], issue: undefined });
    expect(reads).toBe(1);
  });

  it('stops at the first item that is not valid', () => {
    // An empty list with the largest length: a read of every place would not end in time.
    const list = Object.assign([], { length: 2 ** 32 - 1 });

    expect(readMetaScopeRoots(list).issue).toBe(notAListMessage);
  });

  it('reads the items by index, not through the iterator of the list', () => {
    const list = ['route'];
    Object.defineProperty(list, Symbol.iterator, { value: () => ['fn'].values() });

    expect(readMetaScopeRoots(list)).toStrictEqual({ names: ['route'], issue: undefined });
  });
});
