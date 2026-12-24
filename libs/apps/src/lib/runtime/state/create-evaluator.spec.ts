import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { PageRuntimeOptions } from '../app-runtime-options.js';
import { checkedPageOptions } from '../checked-runtime-options.js';
import { WHERE_CAUSE_IS } from '../secrets/cause-of-expression.js';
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
      issueText: `An expression of the app throws. ${WHERE_CAUSE_IS}`,
    };
    expect(failureOf(() => evaluate(['{{ $fn.fail($app.name) }}'], secret))).toEqual(expected);
    expect(failureOf(() => isTrue('$fn.fail($app.name)', secret))).toEqual(expected);
    expect(console.error).not.toHaveBeenCalled();
  });

  it('writes the cause to the console only with `devTools`', () => {
    const cause = new Error('Wrong value Confidential');
    const functions = {
      fail: () => {
        throw cause;
      },
    };

    failureOf(() => evaluator({ functions, devTools: true }).evaluate('{{ $fn.fail() }}', scope));

    expect(vi.mocked(console.error).mock.calls).toEqual([[cause]]);
  });

  it('writes also the cause `undefined`, which a function of the host can throw', () => {
    const functions = {
      fail: () => {
        throw undefined;
      },
    };

    failureOf(() => evaluator({ functions, devTools: true }).evaluate('{{ $fn.fail() }}', scope));

    expect(vi.mocked(console.error).mock.calls).toEqual([[undefined]]);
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
      issueText: `A computed value is too large. ${WHERE_CAUSE_IS}`,
    });
    const longest = Math.max(0, ...join.mock.results.map(({ value }) => String(value).length));
    expect(longest).toBeLessThan(1_000);
  });

  it('writes a value with `$log` to the console only with `devTools`', () => {
    const log = vi.spyOn(console, 'log').mockImplementation(() => undefined);

    expect(evaluator().evaluate('{{ $log($app.name) }}', scope)).toBe('Ada');
    expect(log).not.toHaveBeenCalled();
    expect(evaluator({ devTools: true }).evaluate('{{ $log($app.name) }}', scope)).toBe('Ada');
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
      issueText: `An expression needs too much work. ${WHERE_CAUSE_IS}`,
    });
  });

  describe('with one limit for many calls', () => {
    const list = { $app: { rows: Array.from({ length: 30 }, (_, index) => index) } };
    const count = '{{ $app.rows.filter(row => row > 1).length }}';

    it('counts their work together, and each call after the limit fails', () => {
      const { evaluate, isTrue, inOneComputation } = evaluator({
        limits: { steps: 150 },
        devTools: true,
      });
      const resultOf = (compute: () => unknown) => {
        const result = failureOf(compute);
        return result === 'no failure' ? result : (result as { code: string }).code;
      };

      const results = inOneComputation(() => [
        ...Array.from({ length: 6 }, () => resultOf(() => evaluate(count, list))),
        resultOf(() => isTrue('$app.rows.some(row => row > 1)', list)),
      ]);

      expect(results.slice(0, 2)).toEqual(['no failure', 'no failure']);
      expect(results.slice(-2)).toEqual(['COMPUTATION_TOO_LARGE', 'COMPUTATION_TOO_LARGE']);
      expect(evaluate(count, list)).toBe(28);
      // One time, because each call after the limit has the same cause.
      expect(console.error).toHaveBeenCalledTimes(1);
    });

    it('writes a cause one time for each function, and one time for each call outside', () => {
      const cause = new Error('no access');
      const functions = {
        fail: () => {
          throw cause;
        },
      };
      const { evaluate, inOneComputation } = evaluator({ functions, devTools: true });
      const failTwoTimes = () =>
        [1, 2].map(() => failureOf(() => evaluate('{{ $fn.fail() }}', scope)));

      failTwoTimes();
      expect(console.error).toHaveBeenCalledTimes(2);
      inOneComputation(failTwoTimes);
      expect(console.error).toHaveBeenCalledTimes(3);
      inOneComputation(failTwoTimes);
      expect(console.error).toHaveBeenCalledTimes(4);
    });

    it('uses the limit of the outer function for a function inside it', () => {
      const { evaluate, inOneComputation } = evaluator({ limits: { steps: 150 } });
      const inner = () => inOneComputation(() => evaluate(count, list));

      expect(inner()).toBe(28);
      expect(failureOf(() => inOneComputation(() => Array.from({ length: 10 }, inner)))).toEqual({
        kind: 'stepFailure',
        code: 'COMPUTATION_TOO_LARGE',
        error: { message: 'An expression needs too much work.' },
        issueText: `An expression needs too much work. ${WHERE_CAUSE_IS}`,
      });
    });

    it('ends with an error of the function, and the next call has a new limit', () => {
      const { evaluate, inOneComputation } = evaluator({ limits: { steps: 150 } });
      const fail = () =>
        inOneComputation(() => {
          evaluate([count, count], list);
          throw new Error('no access');
        });

      expect(fail).toThrow('no access');
      expect(fail).toThrow('no access');
      expect(evaluate([count, count], list)).toEqual([28, 28]);
    });
  });
});
