/**
 * Parses, checks, compiles and evaluates expressions with the exports of
 * `@golemui/core/expression-internals`, and prints the results as JSON.
 * `no-code-generation.spec.ts` runs it in a child process with
 * `--disallow-code-generation-from-strings`. With that V8 setting, `eval` and `new Function` throw
 * an EvalError, as in a runtime that forbids them.
 */
import {
  compileExpression,
  type ExpressionPolicy,
  parseAndCheckExpression,
} from '../src/expression-internals';

type FixtureCase = { expression: string; expected: unknown };

const SCOPE = {
  $form: {
    user: { name: 'Ada', age: 36 },
    items: [
      { price: 2, tags: ['a'] },
      { price: 3, tags: [] },
    ],
    note: null,
  },
  $fn: { double: (value: number) => value * 2 },
};

// Each expected value is JSON, because the report is JSON.
const CASES: FixtureCase[] = [
  { expression: '$form.user.name', expected: 'Ada' },
  { expression: '$form.items.0.price', expected: 2 },
  { expression: "$form.user.name === 'Ada' && $form.user.age >= 18", expected: true },
  { expression: "$form.note || 'none'", expected: 'none' },
  { expression: '$form.note ?? 0', expected: 0 },
  { expression: "$form.user.age > 30 ? 'senior' : 'junior'", expected: 'senior' },
  { expression: '$form.user?.name.toUpperCase()', expected: 'ADA' },
  { expression: '$form.items.map(item => item.price * 2)', expected: [4, 6] },
  { expression: "$form.items.filter(item => item.tags.includes('a')).length", expected: 1 },
  { expression: '$form.items.reduce((sum, item) => sum + item.price, 0)', expected: 5 },
  { expression: '$fn.double($form.user.age)', expected: 72 },
  { expression: '`${$form.user.name} is ${$form.user.age}`', expected: 'Ada is 36' },
  {
    expression: '({ name: $form.user.name, prices: [...$form.items.map(item => item.price), 9] })',
    expected: { name: 'Ada', prices: [2, 3, 9] },
  },
  { expression: 'typeof $form.user.age', expected: 'number' },
  { expression: "'name' in $form.user", expected: true },
];

// `warn` compiles with the expression engine. `strict` compiles the run limits too.
const POLICIES: ExpressionPolicy[] = ['warn', 'strict'];

function isCodeGenerationBlocked(): boolean {
  try {
    new Function('return 1');
    return false;
  } catch {
    return true;
  }
}

const results = [];
for (const policy of POLICIES) {
  for (const { expression, expected } of CASES) {
    const checked = parseAndCheckExpression(expression, policy);
    const evaluate = compileExpression(expression, policy);
    results.push({
      expression,
      policy,
      issueCount: checked.issues.length,
      hasTree: checked.tree !== undefined,
      expected,
      value: evaluate(SCOPE),
    });
  }
}

console.log(JSON.stringify({ codeGenerationBlocked: isCodeGenerationBlocked(), results }));
