import { describe, expect, it } from 'vitest';
import { withOptionalReads } from './optional-reads';
import { parseExpression } from './parse-expression';

/**
 * The change of a syntax tree that makes each member read optional.
 *
 * Run: npx vitest run --config libs/core/vite.config.ts src/lib/utils/optional-reads.spec.ts
 */

/** The nodes of a tree as text. The parser writes the position of a node as a key of its array. */
const nodesOf = (tree: unknown) => JSON.stringify(tree);

describe('withOptionalReads', () => {
  it.each([
    ['a member', 'a.b', 'a?.b'],
    ['a chain', 'a.b.c', 'a?.b?.c'],
    ['a computed member', 'a[b]', 'a?.[b]'],
    ['the key of a computed member', 'a[b.c]', 'a?.[b?.c]'],
    ['an index in a path', 'a.0.b', 'a?.[0]?.b'],
    ['the receiver and the arguments of a call', 'a.b.map(c.d)', 'a?.b?.map(c?.d)'],
    ['the body of an arrow function', 'a.map(b => b.c)', 'a?.map(b => b?.c)'],
    ['a template text', '`x${a.b}`', '`x${a?.b}`'],
    ['the items of a list', '[a.b, ...c.d]', '[a?.b, ...c?.d ?? []]'],
    ['a spread in an object', '({ ...a.b, c: 1 })', '({ ...a?.b ?? [], c: 1 })'],
    ['the values of an object', '({ a: b.c, "x.y": d.e })', '({ a: b?.c, "x.y": d?.e })'],
    ['the computed key of an object', '({ [a.b]: 1 })', '({ [a?.b]: 1 })'],
    ['a group and an operator', '!(a.b) && c.d', '!(a?.b) && c?.d'],
    ['a read that is optional already', 'a?.b.c', 'a?.b?.c'],
  ])('makes %s optional', (_, written, optional) => {
    expect(nodesOf(withOptionalReads(parseExpression(written)))).toBe(
      nodesOf(parseExpression(optional)),
    );
  });

  it.each([
    'a',
    '1',
    "'a.b'",
    'undefined',
    '[a, b]',
    '[a]',
    '({ a, b: 1 })',
    'a + b',
    'a[]',
    '(...args) => args',
  ])('gives the same nodes for %s', (expression) => {
    expect(nodesOf(withOptionalReads(parseExpression(expression)))).toBe(
      nodesOf(parseExpression(expression)),
    );
  });

  it('does not change the tree that it gets', () => {
    const tree = parseExpression('a.b[c.d]');

    withOptionalReads(tree);

    expect(tree).toEqual(parseExpression('a.b[c.d]'));
  });
});
