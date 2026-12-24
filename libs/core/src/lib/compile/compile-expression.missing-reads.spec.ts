import { afterEach, describe, expect, it, vi } from 'vitest';
import { EXPRESSION_LIMITS, type ExpressionPolicy } from '../utils/check-expression';
import { compileExpression } from '../utils/justin';
import {
  compileExpressionOfText,
  compileExpressionOfWholeValue,
  compileFormExpression,
  compileFormExpressionWithCache,
  compileRowCondition,
  ROW_INDEXES_SCOPE_KEY,
  type RowLevel,
} from './compile-expression';

/**
 * The option `missingReadsGiveUndefined` of each function that compiles an expression. With the
 * policy `strict`, the evaluator counts its work, and with `warn` outside dev mode it does not. So
 * each case runs with both.
 *
 * Run: npx vitest run --config libs/core/vite.config.ts src/lib/compile/compile-expression.missing-reads.spec.ts
 */

// -----------------------------------------------------------------------------
// Test helpers
// -----------------------------------------------------------------------------

const policies = ['warn', 'strict'] as const;

const scope = {
  $form: { rows: [{ price: 2 }, { price: 3 }], nothing: null },
  $errors: { 'rows.0.price': ['Too low'] },
  $index: 0,
  $fn: { firstOf: (rows?: unknown[]) => rows?.[0], nothing: () => undefined },
};

const usersLevels: RowLevel[] = [
  { declaredItemPath: 'users.items', itemPathParts: ['users.', ''] },
];

/** Each function that compiles one expression, with the option on or off. */
const compilers: [
  string,
  (expression: string, policy: ExpressionPolicy, isOn: boolean) => (scope: any) => unknown,
][] = [
  ['compileExpression', compileExpression],
  ['compileFormExpression', (...args) => compileFormExpression(...args).evaluate],
  ['compileExpressionOfWholeValue', (...args) => compileExpressionOfWholeValue(...args).evaluate],
  ['compileFormExpressionWithCache', (...args) => compileFormExpressionWithCache(...args).evaluate],
  [
    'compileRowCondition',
    (expression, policy, isOn) =>
      compileRowCondition(expression, usersLevels, policy, isOn).evaluate,
  ],
];

const compilersAndPolicies = compilers.flatMap(([name, compile]) =>
  policies.map((policy) => ({ name, compile, policy })),
);

// -----------------------------------------------------------------------------
// Specs
// -----------------------------------------------------------------------------

afterEach(() => {
  vi.restoreAllMocks();
});

describe.each(compilersAndPolicies)(
  'a read through a missing value, $name with the policy $policy',
  ({ compile, policy }) => {
    it.each([
      ['a member', '$form.contact.name'],
      ['a member of null', '$form.nothing.name'],
      ['a computed member', "$form.contact['name']"],
      ['an index', '$form.contact.0'],
      ['a chain', '$form.contact.address.street.name'],
      ['the result of a call', '$fn.nothing().name'],
      ['a computed member after a call', "$fn.nothing()['name']"],
      ['a name that the scope does not have', '$user.name'],
      ['a method of a missing value', '$form.contact.map(row => row.id).length'],
    ])('gives undefined for %s with the option, and throws without it', (_, expression) => {
      expect(compile(expression, policy, true)(scope)).toBeUndefined();
      expect(() => compile(expression, policy, false)(scope)).toThrow(TypeError);
    });

    it('runs the part of the expression after the read', () => {
      expect(compile('$form.contact.rows.length > 0', policy, true)(scope)).toBe(false);
      expect(compile("$form.contact.name ?? 'Nobody'", policy, true)(scope)).toBe('Nobody');
      expect(compile('$form.rows.map(row => row.size.width)', policy, true)(scope)).toEqual([
        undefined,
        undefined,
      ]);
    });

    it.each<[string, string, unknown]>([
      ['a list', '[1, ...$form.contact.rows]', [1]],
      ['a list, from null', '[...$form.nothing.rows, 1]', [1]],
      ['an object', '({ ...$form.contact.address, city: 1 })', { city: 1 }],
    ])('adds nothing for the spread of a missing value in %s', (_, expression, expected) => {
      expect(compile(expression, policy, true)(scope)).toEqual(expected);
    });

    it('gives every argument to a rest parameter', () => {
      expect(compile('$form.rows.map((...args) => args.length)', policy, true)(scope)).toEqual([
        3, 3,
      ]);
    });

    it('throws for an empty index', () => {
      expect(() => compile('$form.rows[].price', policy, true)(scope)).toThrow('Missing index');
    });

    it.each([
      ['a function that the host did not give', '$fn.unknown($form.rows)'],
      ['a method of a number', '$form.rows.length.map(row => row)'],
    ])('throws for a call of %s', (_, expression) => {
      expect(() => compile(expression, policy, true)(scope)).toThrow(/is not a function/);
    });

    it.each([
      '$form.rows.reduce((sum, row) => sum + row.price, 0)',
      '$form.rows.1.price',
      "$errors['rows.' + $index + '.price'][0]",
      '$fn.firstOf($form.rows)',
      '({ [$form.rows[0].price]: $form.rows.map(row => row.price) })',
      "$form.rows.map(row => `${row.price} EUR`).join(', ')",
    ])('gives the same result for %s, which has every value', (expression) => {
      const withOption = compile(expression, policy, true)(scope);

      expect(withOption).toEqual(compile(expression, policy, false)(scope));
      expect(withOption).toBeDefined();
    });
  },
);

describe.each(policies)('the check of an expression with the policy %s', (policy) => {
  it.each([
    ['a member', '$form.rows.constructor'],
    ['a member of a missing value', '$form.contact.constructor'],
    ['a computed member', "$form.contact['__proto__']"],
    ['a method', '$form.contact.constructor()'],
  ])('refuses a forbidden name with the option, as %s', (_, expression) => {
    expect(() => compileExpression(expression, policy, true)).toThrow(/is not allowed|Rejected/);

    const compiled = compileFormExpression(expression, policy, true);
    expect(compiled.failure?.name).toBe('ExpressionRejectedError');
    expect(compiled.failure?.message).toBe(
      compileFormExpression(expression, policy).failure?.message,
    );
  });

  it('gives undefined for a forbidden name that only the evaluation knows', () => {
    const name = { key: 'constructor' };

    expect(
      compileExpression('$form.rows[$name.key]', policy, true)({ ...scope, $name: name }),
    ).toBeUndefined();
  });
});

describe('the length limit of the strict policy with the option', () => {
  const expressionOfLength = (length: number) => {
    const start = '$form.contact.name ?? ';
    return `${start}'${'a'.repeat(length - start.length - 2)}'`;
  };

  it('counts the characters of the text as written', () => {
    const longest = expressionOfLength(EXPRESSION_LIMITS.maxLength);
    const tooLong = expressionOfLength(EXPRESSION_LIMITS.maxLength + 1);

    expect(longest).toHaveLength(400);
    expect(compileExpression(longest, 'strict', true)(scope)).toMatch(/^a+$/);
    expect(compileFormExpression(longest, 'strict', true).failure).toBeUndefined();
    expect(() => compileExpression(tooLong, 'strict', true)).toThrow(/EXPRESSION_TOO_LARGE/);
    expect(compileFormExpression(tooLong, 'strict', true).failure?.message).toMatch(
      /EXPRESSION_TOO_LARGE/,
    );
  });

  it('gives undefined for a read at the depth limit of the tree', () => {
    // Each read is one level of the tree, and `$form` is one more.
    const readOfDepth = (depth: number) => `$form${'.a'.repeat(depth - 1)}`;
    const deepRead = readOfDepth(EXPRESSION_LIMITS.maxDepth);
    const tooDeepRead = readOfDepth(EXPRESSION_LIMITS.maxDepth + 1);

    expect(compileFormExpression(deepRead, 'strict').failure).toBeUndefined();
    expect(compileFormExpression(deepRead, 'strict', true).evaluate(scope)).toBeUndefined();
    expect(compileFormExpression(tooDeepRead, 'strict', true).failure).toBeDefined();
  });
});

describe('a text with a chain through a missing value', () => {
  it.each(policies)('has no text for it with the policy %s', (policy) => {
    const expression = '$form.contact.address.street';

    expect(compileExpressionOfText(expression, policy, true).evaluate(scope)).toBe('');
    expect(() => compileExpressionOfText(expression, policy).evaluate(scope)).toThrow(TypeError);
  });
});

describe('the message of an error', () => {
  it('quotes the expression as written', () => {
    const expression = '$form.rows.map(row => $form.rows.map(other => other.price))';
    const evaluate = compileExpression(expression, 'strict', true);
    const rows = Array.from({ length: 1_500 }, () => ({ price: 1 }));

    expect(() => evaluate({ $form: { rows } })).toThrow(`Rejected expression "${expression}"`);
  });
});

describe('a kept expression', () => {
  it.each(policies)(
    'has one evaluator with the option and one without it, with the policy %s',
    (policy) => {
      const expression = `$form.contact.${policy}`;
      const withoutOption = compileExpression(expression, policy);
      const withOption = compileExpression(expression, policy, true);

      expect(withOption).not.toBe(withoutOption);
      expect(compileExpression(expression, policy)).toBe(withoutOption);
      expect(compileExpression(expression, policy, true)).toBe(withOption);

      const keptWithOption = compileFormExpressionWithCache(expression, policy, true);
      const keptWithoutOption = compileFormExpressionWithCache(expression, policy);

      expect(keptWithOption).not.toBe(keptWithoutOption);
      expect(compileFormExpressionWithCache(expression, policy, true)).toBe(keptWithOption);
      expect(compileFormExpressionWithCache(expression, policy)).toBe(keptWithoutOption);
    },
  );
});

describe.each(policies)('the condition of a widget in a row, with the policy %s', (policy) => {
  const evaluateInSecondRow = (condition: string, isOn: boolean) =>
    compileRowCondition(condition, usersLevels, policy, isOn).evaluate({
      $form: { users: [{ address: { city: 'Rome' } }, {}] },
      [ROW_INDEXES_SCOPE_KEY]: [1],
    });

  it.each([
    ['in code', '$form.users.items.address.city'],
    // The text of each row is compiled alone for this condition.
    [
      'in code and in a quoted text',
      "$form.users.items.address.city ?? $form['$form.users.items']",
    ],
  ])('gives undefined when it names its row %s', (_, condition) => {
    expect(evaluateInSecondRow(condition, true)).toBeUndefined();
    expect(() => evaluateInSecondRow(condition, false)).toThrow(TypeError);
  });
});

describe('the names that an expression reads', () => {
  it('are the same with the option', () => {
    const expression = '$form.rows.map(row => row.price + $meta.tax.rate)';

    expect(compileExpressionOfWholeValue(expression, 'strict', true).reads).toEqual(
      compileExpressionOfWholeValue(expression, 'strict').reads,
    );
  });
});
