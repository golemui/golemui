import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { PageRuntimeOptions } from '../app-runtime-options.js';
import { checkedPageOptions } from '../checked-runtime-options.js';
import { CATALOG } from '../testing/spec-catalog.js';
import type { Json } from '../testing/widgets.js';
import { createEvaluator } from './create-evaluator.js';

function evaluator(options: Partial<PageRuntimeOptions> = {}) {
  return createEvaluator(checkedPageOptions({ catalog: CATALOG, name: 'page', ...options }));
}

function failureOf(compute: () => unknown): unknown {
  try {
    compute();
  } catch (failure) {
    return failure;
  }
  return 'no failure';
}

describe('the evaluator', () => {
  beforeEach(() => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  const rows = [{ id: 1 }];
  const scope = { $app: { rows, name: 'Ada', none: null, zero: 0 }, $results: {} };

  it.each<[string, Json, unknown]>([
    ['a text with no expression', 'Orders', 'Orders'],
    ['a number', 3, 3],
    ['one expression, with its type', '{{ $app.zero }}', 0],
    ['one expression with spaces around it, which is a text', ' {{ $app.zero }} ', ' 0 '],
    ['an expression in a text', 'Hello {{ $app.name }}!', 'Hello Ada!'],
    ['two expressions', '{{ $app.name }}{{ $app.zero }}', 'Ada0'],
    ['a missing value in a text', 'Hello {{ $app.user.name }}!', 'Hello !'],
    ['a value `null` in a text', 'Hello {{ $app.none }}!', 'Hello !'],
    ['a missing value alone', '{{ $results.saved.id }}', undefined],
    [
      'the values in objects and lists',
      { id: '{{ $app.zero }}', list: ['{{ $app.name }}', { deep: '{{ $app.zero }}' }], flag: true },
      { id: 0, list: ['Ada', { deep: 0 }], flag: true },
    ],
  ])('computes %s', (_name, value, expected) => {
    expect(evaluator().evaluate(value, scope)).toEqual(expected);
  });

  it('gives a value of the scope as the same object', () => {
    expect(evaluator().evaluate('{{ $app.rows }}', scope)).toBe(rows);
  });

  it('knows the functions of the host, and a name of the scope cannot replace them', () => {
    const { evaluate } = evaluator({ functions: { double: (value: number) => value * 2 } });

    expect(evaluate('{{ $fn.double(4) }}', { ...scope, $fn: {} })).toBe(8);
  });

  it.each([
    ['$app.zero === 0', true],
    ['$app.zero', false],
    ['$app.name', false],
    ['$app.user.name === undefined', true],
  ])('gives for the condition %s the result %s', (expression, expected) => {
    expect(evaluator().isTrue(expression, scope)).toBe(expected);
  });

  it('gives a failed step for an expression that throws, with no value in the text', () => {
    const secret = { $app: { name: 'Confidential' } };
    const functions = {
      fail: (value: string) => {
        throw new Error(`Wrong value ${value}`);
      },
    };
    const { evaluate, isTrue } = evaluator({ functions });

    const expected = {
      kind: 'stepFailure',
      code: 'STEP_FAILED',
      error: { message: 'An expression of the app throws.' },
    };
    expect(failureOf(() => evaluate(['{{ $fn.fail($app.name) }}'], secret))).toEqual(expected);
    expect(failureOf(() => isTrue('$fn.fail($app.name)', secret))).toEqual(expected);
    // A developer finds the cause in the console.
    expect(vi.mocked(console.error).mock.calls[0]).toEqual([new Error('Wrong value Confidential')]);
  });

  it('gives a failed step for a value that is too large', () => {
    const { evaluate } = evaluator({ limits: { valuePlaces: 5 } });

    expect(evaluate('{{ $app.rows }}', { $app: { rows: [1, 2, 3] } })).toEqual([1, 2, 3]);
    expect(
      failureOf(() => evaluate('{{ $app.rows }}', { $app: { rows: [1, 2, 3, 4, 5, 6] } })),
    ).toMatchObject({ kind: 'stepFailure', code: 'VALUE_TOO_LARGE' });
  });

  it.each([
    ['many parts with one long text', '{{ $app.long }}'.repeat(50)],
    ['a list in a text', 'Rows {{ $app.rows }}'],
    [
      'lists that share their items',
      `Rows {{ [${Array(30).fill(0)}].reduce((list) => [list, list], [0]) }}`,
    ],
  ])('stops a text before it is built for %s', (_name, text) => {
    const join = vi.spyOn(Array.prototype, 'join');
    const { evaluate } = evaluator({ limits: { valuePlaces: 1_000 } });
    const large = {
      $app: { long: 'x'.repeat(5_000), rows: Array.from({ length: 2_000 }, () => 1) },
    };
    join.mockClear();

    const failure = failureOf(() => evaluate(text, large));

    expect(failure).toEqual({
      kind: 'stepFailure',
      code: 'VALUE_TOO_LARGE',
      error: { message: 'A computed value is too large.' },
    });
    const longest = Math.max(0, ...join.mock.results.map(({ value }) => String(value).length));
    expect(longest).toBeLessThan(1_000);
  });

  it('writes a value for a developer to the console with `$log`', () => {
    const log = vi.spyOn(console, 'log').mockImplementation(() => undefined);

    const { evaluate } = evaluator();
    evaluate('{{ $log($app.name) }}', scope);

    expect(log.mock.calls.flat()).toContain('Ada');
  });

  it('compiles an expression one time for many values', () => {
    const createFunction = vi.spyOn(String.prototype, 'charCodeAt');
    const { evaluate } = evaluator();
    const text = '{{ $app.zero + 1_234 }}'.replace('_', '');
    evaluate(text, scope);
    const readsOfFirst = createFunction.mock.calls.length;
    createFunction.mockClear();

    for (let count = 0; count < 100; count += 1) {
      evaluate(text, scope);
    }

    expect(readsOfFirst).toBeGreaterThan(0);
    expect(createFunction.mock.calls.length).toBeLessThan(readsOfFirst * 2);
  });

  it('counts the work of all expressions of one value together', () => {
    const { evaluate } = evaluator({ limits: { steps: 150 } });
    const list = { $app: { rows: Array.from({ length: 30 }, (_, index) => index) } };
    const count = '{{ $app.rows.filter(row => row > 1).length }}';

    expect(evaluate([count], list)).toEqual([28]);
    expect(failureOf(() => evaluate(Array(10).fill(count), list))).toEqual({
      kind: 'stepFailure',
      code: 'COMPUTATION_TOO_LARGE',
      error: { message: 'An expression needs too much work.' },
    });
  });
});
