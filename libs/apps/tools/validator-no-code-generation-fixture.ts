/**
 * Checks two page bodies with the export of `@golemui/apps/validator`, and prints the inputs and
 * the results as JSON. `validate/no-code-generation.spec.ts` runs it in a child process with
 * `--disallow-code-generation-from-strings`. With that V8 setting, `eval` and `new Function`
 * throw an EvalError, as in a runtime that forbids them.
 */
import type { AppCatalog } from '../src/index';
import { validatePageBody } from '../src/validator';

function isCodeGenerationBlocked(): boolean {
  try {
    new Function('return 1');
    return false;
  } catch {
    return true;
  }
}

// The shapes have a `pattern`, a `$ref` to a named shape, an `anyOf` and an `enum`, so the two
// page bodies run the code for each of these keywords.
const catalog: AppCatalog = {
  timeinput: {
    kind: 'input',
    events: ['load', 'change'],
    props: {
      min: { type: 'string', pattern: '^\\d{2}:\\d{2}$' },
      size: { enum: ['small', 'medium', 'large'] },
      step: { anyOf: [{ type: 'integer', minimum: 1 }, { const: 'auto' }] },
      presets: { type: 'array', items: { $ref: '#/$defs/preset' } },
    },
    $defs: {
      preset: {
        type: 'object',
        properties: { label: { type: 'string' }, time: { $ref: '#/$defs/time' } },
        required: ['label', 'time'],
        additionalProperties: false,
      },
      time: { type: 'string', pattern: '^\\d{2}:\\d{2}$' },
    },
  },
};

const validPageBody = {
  states: { compact: "$form.size === 'small'" },
  body: [
    {
      kind: 'input',
      type: 'timeinput',
      path: 'start',
      props: {
        min: '08:00',
        size: 'small',
        'size.compact': 'medium',
        step: 'auto',
        presets: [{ label: 'Morning', time: '09:30' }],
      },
    },
  ],
};

const wrongPageBody = {
  body: [
    {
      kind: 'input',
      type: 'timeinput',
      path: 'start',
      props: {
        min: '8 am',
        size: 'huge',
        step: 0,
        presets: [{ label: 'Morning', time: '9:30' }],
      },
    },
  ],
};

const pageBodies = [validPageBody, wrongPageBody];

console.log(
  JSON.stringify({
    codeGenerationBlocked: isCodeGenerationBlocked(),
    catalog,
    pageBodies,
    results: pageBodies.map((pageBody) => validatePageBody(pageBody, { catalog })),
  }),
);
