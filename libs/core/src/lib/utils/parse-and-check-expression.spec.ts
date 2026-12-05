import { describe, expect, it } from 'vitest';
import {
  checkExpression,
  EXPRESSION_LIMITS,
  type ExpressionIssue,
  type ExpressionNode,
  type ExpressionPolicy,
  ExpressionRejectedError,
  parseAndCheckExpression,
} from './check-expression';
import { compileExpression } from './justin';

const POLICIES: ExpressionPolicy[] = ['warn', 'strict'];

// A method outside the list of allowed methods: an issue of the strict policy only.
const STRICT_POLICY_ISSUE = "$form.name.startsWith('A')";
// A method that writes into the data: an issue of every policy.
const EVERY_POLICY_ISSUE = '$form.tags.push(9)';
// A destructured parameter fails only with strict. The name `constructor` fails with every policy.
const BOTH_KINDS_OF_ISSUE = '$form.items.map(({ constructor }) => 1).length > 0';
const DOES_NOT_PARSE = '$form.a +';

/**
 * Copies a tree as plain arrays. The parser leaves index 0 of a constant empty and gives some
 * nodes a `loc` property, and a literal in a spec has neither.
 */
function plainTree(node: unknown): unknown {
  return Array.isArray(node) ? Array.from(node, plainTree) : node;
}

/** The issue of the error that `compileExpression` throws, or undefined when it compiles. */
function issueThatCompileThrows(
  expression: string,
  policy: ExpressionPolicy,
): ExpressionIssue | undefined {
  try {
    compileExpression(expression, policy);
    return undefined;
  } catch (error) {
    if (error instanceof ExpressionRejectedError) {
      return error.issue;
    }
    throw error;
  }
}

describe('parseAndCheckExpression', () => {
  describe('the form of the tree', () => {
    it.each<[string, string, ExpressionNode]>([
      ['a member access', '$form.user.name', ['.', ['.', '$form', 'user'], 'name']],
      ['an optional member access', '$form?.user', ['?.', '$form', 'user']],
      [
        'a dot index, as a bracket index',
        '$form.items.0.price',
        ['.', ['[]', ['.', '$form', 'items'], [undefined, 0]], 'price'],
      ],
      [
        'a call of an allowed method',
        "$form.tags.includes('a')",
        ['()', ['.', ['.', '$form', 'tags'], 'includes'], [undefined, 'a']],
      ],
      [
        'a call with no argument',
        '$form.name.trim()',
        ['()', ['.', ['.', '$form', 'name'], 'trim'], null],
      ],
      [
        'a call with two arguments',
        '$fn.total($form.a, 2)',
        ['()', ['.', '$fn', 'total'], [',', ['.', '$form', 'a'], [undefined, 2]]],
      ],
      [
        'a call with an arrow function',
        '$form.items.map(item => item.price)',
        ['()', ['.', ['.', '$form', 'items'], 'map'], ['=>', 'item', ['.', 'item', 'price']]],
      ],
      ['===', '$form.a === 1', ['===', ['.', '$form', 'a'], [undefined, 1]]],
      ['&&', '$form.a && $form.b', ['&&', ['.', '$form', 'a'], ['.', '$form', 'b']]],
      ['||', '$form.a || $form.b', ['||', ['.', '$form', 'a'], ['.', '$form', 'b']]],
      [
        '? :',
        "$form.a ? 'yes' : 'no'",
        ['?', ['.', '$form', 'a'], [undefined, 'yes'], [undefined, 'no']],
      ],
      ['a group', '($form.a)', ['()', ['.', '$form', 'a']]],
      ['a text constant', "'text'", [undefined, 'text']],
      ['a number constant', '42', [undefined, 42]],
      ['the constant undefined', 'undefined', []],
    ])('returns the tree of %s', (_kind, expression, tree) => {
      const checked = parseAndCheckExpression(expression, 'strict');

      expect(checked.issues).toEqual([]);
      expect(checked.failure).toBeUndefined();
      expect(plainTree(checked.tree)).toStrictEqual(tree);
    });
  });

  describe.each(POLICIES)('the issues with the %s policy', (policy) => {
    it.each([
      '$form.age >= 18',
      STRICT_POLICY_ISSUE,
      EVERY_POLICY_ISSUE,
      BOTH_KINDS_OF_ISSUE,
      DOES_NOT_PARSE,
    ])('are the issues of checkExpression for %s', (expression) => {
      expect(parseAndCheckExpression(expression, policy).issues).toEqual(
        checkExpression(expression),
      );
    });
  });

  describe('the failure', () => {
    it('is undefined with the warn policy for an issue of the strict policy', () => {
      const checked = parseAndCheckExpression(STRICT_POLICY_ISSUE, 'warn');

      expect(checked.issues.map((issue) => issue.failsIn)).toEqual(['strict-policy']);
      expect(checked.failure).toBeUndefined();
    });

    it('is the issue with the strict policy for an issue of the strict policy', () => {
      const checked = parseAndCheckExpression(STRICT_POLICY_ISSUE, 'strict');

      expect(checked.issues.map((issue) => issue.failsIn)).toEqual(['strict-policy']);
      expect(checked.failure).toBe(checked.issues[0]);
    });

    it.each(POLICIES)('is an issue of every policy with the %s policy', (policy) => {
      const checked = parseAndCheckExpression(EVERY_POLICY_ISSUE, policy);

      expect(checked.failure?.failsIn).toBe('every-policy');
      expect(checked.issues).toContain(checked.failure);
    });

    it('is the issue of every policy when an issue of the strict policy comes first', () => {
      const checked = parseAndCheckExpression(BOTH_KINDS_OF_ISSUE, 'strict');

      expect(checked.issues[0].failsIn).toBe('strict-policy');
      expect(checked.failure?.message).toBe(
        'The name "constructor" is not allowed as an arrow parameter.',
      );
    });

    it('uses the rules of strict for a policy that is not known', () => {
      const checked = parseAndCheckExpression(STRICT_POLICY_ISSUE, 'Strict' as ExpressionPolicy);

      expect(checked.failure).toBe(checked.issues[0]);
    });

    it('uses the warn policy when the caller gives no policy', () => {
      expect(parseAndCheckExpression(STRICT_POLICY_ISSUE).failure).toBeUndefined();
    });
  });

  describe('the tree of an expression with issues', () => {
    it.each(POLICIES)('is returned for a rejected expression with the %s policy', (policy) => {
      const checked = parseAndCheckExpression(EVERY_POLICY_ISSUE, policy);

      expect(checked.failure).toBeDefined();
      expect(plainTree(checked.tree)).toStrictEqual([
        '()',
        ['.', ['.', '$form', 'tags'], 'push'],
        [undefined, 9],
      ]);
    });

    it.each(POLICIES)(
      'is undefined for a text that does not parse with the %s policy',
      (policy) => {
        const checked = parseAndCheckExpression(DOES_NOT_PARSE, policy);

        expect(checked.issues.map((issue) => issue.code)).toEqual(['EXPRESSION_PARSE_ERROR']);
        expect(checked.failure).toBe(checked.issues[0]);
        expect(checked.tree).toBeUndefined();
      },
    );
  });

  describe('a text over the length limit', () => {
    it('is not parsed with the strict policy', () => {
      // The text does not parse. With `strict` the length is checked first.
      const expression = `${DOES_NOT_PARSE}${' '.repeat(EXPRESSION_LIMITS.maxLength)}`;

      const checked = parseAndCheckExpression(expression, 'strict');

      expect(checked.issues.map((issue) => issue.code)).toEqual(['EXPRESSION_TOO_LARGE']);
      expect(checked.failure).toBe(checked.issues[0]);
      expect(checked.tree).toBeUndefined();
    });

    it('is parsed with the warn policy, and its length does not make it fail', () => {
      const longText = 'x'.repeat(EXPRESSION_LIMITS.maxLength);

      const checked = parseAndCheckExpression(`$form.a === '${longText}'`, 'warn');

      expect(checked.issues.map((issue) => issue.code)).toEqual(['EXPRESSION_TOO_LARGE']);
      expect(checked.failure).toBeUndefined();
      expect(plainTree(checked.tree)).toStrictEqual([
        '===',
        ['.', '$form', 'a'],
        [undefined, longText],
      ]);
    });
  });

  describe.each(POLICIES)('the failure and compileExpression with the %s policy', (policy) => {
    it.each(['$form.age >= 18', STRICT_POLICY_ISSUE, EVERY_POLICY_ISSUE, BOTH_KINDS_OF_ISSUE])(
      'is the issue that compileExpression throws for %s',
      (expression) => {
        expect(parseAndCheckExpression(expression, policy).failure).toEqual(
          issueThatCompileThrows(expression, policy),
        );
      },
    );
  });

  describe('the failure and compileExpression for a text that is not parsed', () => {
    it('is the length issue that compileExpression throws with the strict policy', () => {
      const expression = `${DOES_NOT_PARSE}${' '.repeat(EXPRESSION_LIMITS.maxLength)}`;

      const { failure } = parseAndCheckExpression(expression, 'strict');

      expect(failure?.code).toBe('EXPRESSION_TOO_LARGE');
      expect(failure).toEqual(issueThatCompileThrows(expression, 'strict'));
    });

    it.each(POLICIES)(
      'is a parse error with the %s policy, where compileExpression throws the parser error',
      (policy) => {
        expect(parseAndCheckExpression(DOES_NOT_PARSE, policy).failure?.code).toBe(
          'EXPRESSION_PARSE_ERROR',
        );
        expect(() => compileExpression(DOES_NOT_PARSE, policy)).toThrow(SyntaxError);
      },
    );
  });
});
