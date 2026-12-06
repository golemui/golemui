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

  // Each name of SCOPE_ROOTS is refused. form-scope.spec.ts checks that the scope of an expression
  // has the values of SCOPE_ROOTS and no other.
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

describe('a list whose read throws', () => {
  const cannotBeReadMessage = (errorText: string): string =>
    `metaScopeRoots cannot be read: ${errorText}`;

  /** A list of two names. A read of the item at `position` throws `thrown`. */
  const listWithItemThatThrows = (position: number, thrown: unknown): string[] => {
    const list = ['route', 'user'];
    Object.defineProperty(list, position, {
      enumerable: true,
      get: () => {
        throw thrown;
      },
    });
    return list;
  };

  it('gives the text of the error as the issue, and no name', () => {
    expect(readMetaScopeRoots(listWithItemThatThrows(0, new Error('boom')))).toStrictEqual({
      names: [],
      issue: cannotBeReadMessage('boom'),
    });
  });

  it('gives no name when the item after a valid name throws', () => {
    expect(readMetaScopeRoots(listWithItemThatThrows(1, new Error('boom')))).toStrictEqual({
      names: [],
      issue: cannotBeReadMessage('boom'),
    });
  });

  it('gives the issue for a Proxy whose length throws', () => {
    const list = new Proxy(['route'], {
      get: (target, key, receiver) => {
        if (key === 'length') {
          throw new Error('no length');
        }
        return Reflect.get(target, key, receiver);
      },
    });

    expect(readMetaScopeRoots(list)).toStrictEqual({
      names: [],
      issue: cannotBeReadMessage('no length'),
    });
  });

  it('gives the issue for a Proxy that is revoked', () => {
    const { proxy, revoke } = Proxy.revocable(['route'], {});
    revoke();
    // The engine writes the text of this error.
    let errorText = '';
    try {
      Array.isArray(proxy);
    } catch (error) {
      errorText = (error as Error).message;
    }

    expect(errorText).not.toBe('');
    expect(readMetaScopeRoots(proxy)).toStrictEqual({
      names: [],
      issue: cannotBeReadMessage(errorText),
    });
  });

  it.each([
    ['a text', 'no list', 'no list'],
    ['undefined', undefined, 'undefined'],
  ])('writes a thrown value that is no Error as a text: %s', (_label, thrown, errorText) => {
    expect(readMetaScopeRoots(listWithItemThatThrows(0, thrown)).issue).toBe(
      cannotBeReadMessage(errorText),
    );
  });

  it('gives the issue without a text of the error when the thrown value has no text', () => {
    // An object without a prototype has no `toString`.
    const thrown: unknown = Object.create(null);

    expect(readMetaScopeRoots(listWithItemThatThrows(0, thrown))).toStrictEqual({
      names: [],
      issue: 'metaScopeRoots cannot be read.',
    });
  });

  it('gives the same message through metaScopeRootsIssue', () => {
    expect(metaScopeRootsIssue(listWithItemThatThrows(0, new Error('boom')))).toBe(
      cannotBeReadMessage('boom'),
    );
  });
});
