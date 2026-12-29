import {
  compileExpression,
  ComputationTooLargeError,
  ExpressionRejectedError,
  runComputation,
} from '@golemui/core/expression-internals';
import { Debug, isOneTemplate, ValueTooLargeError, withinPlaces } from '@golemui/core/internals';
import type { TemplateValue } from '../../format/json-value.js';
import { templatePartsOf } from '../../validate/template-parts.js';
import type { AppRuntimeIssueCode } from '../app-runtime-issue.js';
import type { CheckedSharedOptions } from '../checked-runtime-options.js';
import type { RuntimeCore, StepFailure } from '../runtime-core.js';
import { WHERE_CAUSE_IS, writeCause } from '../secrets/cause-of-expression.js';

type Scope = { readonly [name: string]: unknown };

const MESSAGES: { readonly [code in AppRuntimeIssueCode]?: string } = {
  VALUE_TOO_LARGE: 'A computed value is too large.',
  COMPUTATION_TOO_LARGE: 'An expression needs too much work.',
};

/** Code of the host can also throw `undefined`, so this is a value that nobody else has. */
const NOTHING_WRITTEN = Symbol();

function failureOf(cause: unknown): StepFailure {
  const code: AppRuntimeIssueCode =
    cause instanceof ValueTooLargeError
      ? 'VALUE_TOO_LARGE'
      : cause instanceof ComputationTooLargeError || cause instanceof ExpressionRejectedError
        ? 'COMPUTATION_TOO_LARGE'
        : 'STEP_FAILED';
  // The text of the cause can have a value that the user typed, and the page can show the message.
  const message = MESSAGES[code] ?? 'An expression of the app throws.';
  return {
    kind: 'stepFailure',
    code,
    error: { message },
    issueText: `${message} ${WHERE_CAUSE_IS}`,
  };
}

function resultOf(expression: string, scope: Scope): unknown {
  // The validator accepted the expression, so it always compiles. Core keeps the compiled one.
  return compileExpression(expression, 'strict', true)(scope);
}

/**
 * Creates the function that computes a value of the document with the names of a scope.
 *
 * @param valuePlaces - The largest size of one computed value.
 */
function createReader(valuePlaces: number): (value: unknown, scope: Scope) => unknown {
  /** JavaScript converts a list of any size, so the size is checked before. */
  function writtenText(result: unknown): string {
    return typeof result === 'object' && result !== null
      ? String(withinPlaces(result, valuePlaces))
      : String(result ?? '');
  }

  function textOf(text: string, scope: Scope): unknown {
    const parts = [...templatePartsOf(text)].filter(({ expression }) => expression !== undefined);
    if (parts.length === 0) {
      return text;
    }
    if (isOneTemplate(text)) {
      return resultOf(parts[0].expression as string, scope);
    }
    const written: string[] = [];
    let end = 0;
    for (const part of parts) {
      const result = resultOf(part.expression as string, scope);
      written.push(text.slice(end, part.start), writtenText(result));
      end = part.end;
    }
    written.push(text.slice(end));
    // Before the join, because many parts can show the same long text.
    return withinPlaces(written, valuePlaces).join('');
  }

  function valueOf(value: unknown, scope: Scope): unknown {
    if (typeof value === 'string') {
      return textOf(value, scope);
    }
    if (Array.isArray(value)) {
      return value.map((item) => valueOf(item, scope));
    }
    if (typeof value === 'object' && value !== null) {
      return Object.fromEntries(
        Object.entries(value).map(([key, item]) => [key, valueOf(item, scope)]),
      );
    }
    return value;
  }

  return valueOf;
}

/**
 * Creates the one place that computes a value of the document outside a form: the args of a
 * request, the value of a step, a title, the `data` of a page.
 *
 * @param options - The functions and the limits of the host, and `devTools`, which writes the cause
 * of an expression that throws.
 * @returns The three functions of `RuntimeCore`.
 * @example
 * const { evaluate } = createEvaluator(options);
 * evaluate({ id: '{{ $route.params.id }}' }, { $route: { params: { id: '42' } } }); // { id: '42' }
 */
export function createEvaluator({
  functions,
  limits,
  devTools,
}: Pick<CheckedSharedOptions, 'functions' | 'limits' | 'devTools'>): Pick<
  RuntimeCore,
  'evaluate' | 'isTrue' | 'inOneComputation'
> {
  const { valuePlaces, ...computation } = limits;
  const valueOf = createReader(valuePlaces);
  const $log = devTools ? Debug.log : Debug.pass;
  let isComputing = false;
  let writtenCause: unknown = NOTHING_WRITTEN;

  function inOneComputation<Result>(work: () => Result): Result {
    if (isComputing) {
      return work();
    }
    isComputing = true;
    try {
      return runComputation(computation, work);
    } finally {
      isComputing = false;
      writtenCause = NOTHING_WRITTEN;
    }
  }

  function compute<Result>(scope: Scope, read: (complete: Scope) => Result): Result {
    try {
      return inOneComputation(() =>
        withinPlaces(read({ ...scope, $fn: functions, $log }), valuePlaces),
      );
    } catch (cause) {
      // After the limit, each later value has the same cause.
      if (cause !== writtenCause) {
        writeCause(cause, { devTools });
        writtenCause = isComputing ? cause : NOTHING_WRITTEN;
      }
      throw failureOf(cause);
    }
  }
  return {
    inOneComputation,
    evaluate: (value: TemplateValue, scope) =>
      compute(scope, (complete) => valueOf(value, complete)),
    isTrue: (expression, scope) =>
      compute(scope, (complete) => resultOf(expression, complete) === true),
  };
}
