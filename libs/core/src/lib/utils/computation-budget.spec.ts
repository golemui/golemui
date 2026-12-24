import { afterEach, describe, expect, it, vi } from 'vitest';
import { errorCodes } from '../errors';
import { type ExpressionPolicy, ExpressionRejectedError } from './check-expression';
import {
  assertBuiltSizeIsLeft,
  chargeBuiltSize,
  chargeStepsOfForm,
  type ComputationLimits,
  ComputationTooLargeError,
  currentBudget,
  isComputationStopped,
  runComputation,
  runWithOwnBudget,
} from './computation-budget';
import { compileAsTextWithRunLimits, compileWithRunLimits } from './expression-run-limits';
import { compileExpression } from './justin';
import { parseExpression } from './parse-expression';

/**
 * The limits for all the evaluations of one computation together.
 *
 * Run: npx vitest run --config libs/core/vite.config.ts src/lib/utils/computation-budget.spec.ts
 */

// -----------------------------------------------------------------------------
// Test helpers
// -----------------------------------------------------------------------------

/** An evaluation of it counts 1 step for the call of `map`, and 1 for each row. */
const READ_ROWS = '$form.rows.map(row => row)';
const readRows = compileExpression(READ_ROWS, 'strict');

const formWithRows = (rowCount: number) => ({
  $form: { rows: Array.from({ length: rowCount }, (_, index) => index) },
});

const limitsOf = (limits: Partial<ComputationLimits>): ComputationLimits => ({
  steps: 1_000_000,
  builtSize: 10_000_000,
  ...limits,
});

/** What a function throws, or `undefined`. */
const thrownBy = (run: () => unknown): unknown => {
  try {
    run();
    return undefined;
  } catch (error) {
    return error;
  }
};

const compileWithLimits = (
  expression: string,
  maxSteps: number,
  maxBuiltSize = 1_000_000,
  policy: ExpressionPolicy = 'strict',
) =>
  compileWithRunLimits(parseExpression(expression), expression, policy, {
    maxSteps,
    maxBuiltSize,
  });

// -----------------------------------------------------------------------------
// Specs
// -----------------------------------------------------------------------------

afterEach(() => {
  vi.restoreAllMocks();
});

describe('a computation with a budget', () => {
  it('counts the steps of all its evaluations together', () => {
    runComputation(limitsOf({ steps: 33 }), () => {
      // Three evaluations of 11 steps use the budget exactly.
      readRows(formWithRows(10));
      readRows(formWithRows(10));
      readRows(formWithRows(10));

      expect(currentBudget()?.stepsLeft).toBe(0);
      expect(isComputationStopped()).toBe(false);

      expect(() => readRows(formWithRows(10))).toThrow(ComputationTooLargeError);
      expect(isComputationStopped()).toBe(true);
    });
  });

  it('counts what all its evaluations build together', () => {
    runComputation(limitsOf({ builtSize: 25 }), () => {
      readRows(formWithRows(10));
      readRows(formWithRows(10));

      expect(currentBudget()?.builtSizeLeft).toBe(5);
      const error = thrownBy(() => readRows(formWithRows(10)));

      expect(error).toBeInstanceOf(ComputationTooLargeError);
      expect((error as Error).message).toContain('built or returned more than 25 characters');
    });
  });

  it('counts the conversion of a result to a text', () => {
    const rowsAsText = compileAsTextWithRunLimits(
      parseExpression('$form.rows'),
      '$form.rows',
      'strict',
    );

    runComputation(limitsOf({ steps: 15 }), () => {
      expect(rowsAsText(formWithRows(10))).toBe('0,1,2,3,4,5,6,7,8,9');
      expect(() => rowsAsText(formWithRows(10))).toThrow(ComputationTooLargeError);
    });
  });

  it('runs no evaluation after the limit, also not one that needs no step', () => {
    const readName = compileExpression('$fn.name', 'strict');
    const name = vi.fn(() => 'Ada');
    const scope = { $fn: Object.defineProperty({}, 'name', { get: name }) };

    runComputation(limitsOf({ steps: 5 }), () => {
      expect(readName(scope)).toBe('Ada');
      const first = thrownBy(() => readRows(formWithRows(10)));

      expect(first).toBeInstanceOf(ComputationTooLargeError);
      expect(thrownBy(() => readName(scope))).toBe(first);
      expect(name).toHaveBeenCalledTimes(1);
    });
  });

  it('names the limit of the whole form, with a code of its own', () => {
    const error = runComputation(limitsOf({ steps: 5 }), () =>
      thrownBy(() => readRows(formWithRows(10))),
    ) as ComputationTooLargeError;

    expect(error).not.toBeInstanceOf(ExpressionRejectedError);
    expect(error.name).toBe('ComputationTooLargeError');
    expect(error.code).toBe(51);
    expect(errorCodes.computationTooLargeError).toBe(51);
    expect(error.message).toContain(
      'All the expressions of the form together used more than 5 steps in one computation. ' +
        'This is the limit of the whole form, and not the limit of one expression.',
    );
  });

  it('does not count an evaluation with the policy warn', () => {
    const readRowsWithWarn = compileWithLimits(READ_ROWS, 1_000, 1_000, 'warn');

    runComputation(limitsOf({ steps: 5, builtSize: 5 }), () => {
      expect(readRowsWithWarn(formWithRows(10))).toHaveLength(10);
      expect(readRowsWithWarn(formWithRows(10))).toHaveLength(10);
      expect(currentBudget()).toMatchObject({ stepsLeft: 5, builtSizeLeft: 5 });
    });
  });

  it('never stops for a limit of Infinity', () => {
    runComputation({ steps: Infinity, builtSize: Infinity }, () => {
      expect(readRows(formWithRows(10))).toHaveLength(10);
      expect(isComputationStopped()).toBe(false);
    });
  });

  it('stops at the first step for a limit of 0 steps', () => {
    runComputation(limitsOf({ steps: 0 }), () => {
      // The call of `map` is the only step.
      expect(() => readRows(formWithRows(0))).toThrow(ComputationTooLargeError);
    });
  });

  it.each(['steps', 'builtSize'] as const)(
    'stops at the first count for a limit of NaN for %s',
    (limit) => {
      runComputation(limitsOf({ [limit]: NaN }), () => {
        expect(() => readRows(formWithRows(1))).toThrow(ComputationTooLargeError);
        expect(isComputationStopped()).toBe(true);
      });
    },
  );
});

describe('the steps of the form itself', () => {
  it('are 1 step for each evaluation, and take nothing from the steps of the expressions', () => {
    const readNumber = compileExpression('1', 'strict');

    runComputation(limitsOf({ steps: 3 }), () => {
      expect([readNumber(), readNumber(), readNumber()]).toEqual([1, 1, 1]);
      expect(currentBudget()?.stepsLeft).toBe(3);

      expect(() => readNumber()).toThrow(ComputationTooLargeError);
      expect(isComputationStopped()).toBe(true);
    });
  });

  it('stop the first evaluation for a limit of NaN steps', () => {
    const readNumber = compileExpression('1', 'strict');

    runComputation(limitsOf({ steps: NaN }), () => {
      expect(() => readNumber()).toThrow(ComputationTooLargeError);
    });
  });

  it('stop the computation when they are more than the limit, and always throw after it', () => {
    runComputation(limitsOf({ steps: 10 }), () => {
      chargeStepsOfForm(10);

      const error = thrownBy(() => chargeStepsOfForm(1));

      expect(error).toBeInstanceOf(ComputationTooLargeError);
      expect((error as Error).message).toContain('used more than 10 steps');
      expect(thrownBy(() => chargeStepsOfForm(0))).toBe(error);
    });
    expect(() => chargeStepsOfForm(1_000)).not.toThrow();
  });
});

describe('the built size that the form itself uses', () => {
  it('is a part of the built size that the evaluations use too', () => {
    runComputation(limitsOf({ builtSize: 25 }), () => {
      readRows(formWithRows(10));
      chargeBuiltSize(15);

      expect(currentBudget()?.builtSizeLeft).toBe(0);
      expect(isComputationStopped()).toBe(false);

      expect(() => chargeBuiltSize(1)).toThrow(ComputationTooLargeError);
      expect(isComputationStopped()).toBe(true);
      expect(() => readRows(formWithRows(1))).toThrow(ComputationTooLargeError);
    });
  });

  it('has the same limit one more time after a limit', () => {
    runComputation(limitsOf({ steps: 5, builtSize: 100 }), () => {
      const error = thrownBy(() => readRows(formWithRows(10)));

      chargeBuiltSize(60);
      chargeBuiltSize(40);
      expect(() => assertBuiltSizeIsLeft()).not.toThrow();

      expect(thrownBy(() => chargeBuiltSize(1))).toBe(error);
      expect(thrownBy(() => assertBuiltSizeIsLeft())).toBe(error);
    });
  });

  it('has no limit outside a computation', () => {
    expect(() => chargeBuiltSize(1_000)).not.toThrow();
    expect(() => assertBuiltSizeIsLeft()).not.toThrow();
  });
});

describe('a part of a computation with a budget of its own', () => {
  it('has the same limits, and takes nothing from the budget of the computation', () => {
    runComputation(limitsOf({ steps: 11 }), () => {
      readRows(formWithRows(10));

      expect(runWithOwnBudget(() => readRows(formWithRows(10)))).toHaveLength(10);
      expect(currentBudget()?.stepsLeft).toBe(0);
      expect(isComputationStopped()).toBe(false);
    });
  });

  it('can evaluate after the computation passed a limit', () => {
    runComputation(limitsOf({ steps: 11 }), () => {
      const failure = thrownBy(() => readRows(formWithRows(20)));

      expect(runWithOwnBudget(() => readRows(formWithRows(10)))).toHaveLength(10);
      expect(thrownBy(() => readRows(formWithRows(1)))).toBe(failure);
    });
  });

  it('stops the computation when it passes a limit, also when it throws', () => {
    runComputation(limitsOf({ steps: 11 }), () => {
      expect(() => runWithOwnBudget(() => readRows(formWithRows(20)))).toThrow(
        ComputationTooLargeError,
      );
      expect(isComputationStopped()).toBe(true);
    });
  });

  it('has no budget outside a computation', () => {
    expect(runWithOwnBudget(currentBudget)).toBeUndefined();
  });
});

describe('the end of a computation', () => {
  it('ends the budget', () => {
    runComputation(limitsOf({ steps: 5 }), () => thrownBy(() => readRows(formWithRows(10))));

    expect(currentBudget()).toBeUndefined();
    expect(isComputationStopped()).toBe(false);
    expect(readRows(formWithRows(10))).toHaveLength(10);
  });

  it('ends the budget when the computation throws', () => {
    expect(() =>
      runComputation(limitsOf({ steps: 5 }), () => {
        throw new Error('stop');
      }),
    ).toThrow('stop');

    expect(currentBudget()).toBeUndefined();
  });
});

describe('the limit of one evaluation in a computation with a budget', () => {
  it('is reported with its own error, and its steps count in the budget', () => {
    const evaluate = compileWithLimits(READ_ROWS, 8);

    runComputation(limitsOf({ steps: 20 }), () => {
      expect(() => evaluate(formWithRows(10))).toThrow(ExpressionRejectedError);
      // The evaluation used all of its 8 steps.
      expect(currentBudget()?.stepsLeft).toBe(12);
      expect(isComputationStopped()).toBe(false);
      expect(readRows(formWithRows(10))).toHaveLength(10);
      expect(currentBudget()?.stepsLeft).toBe(1);
    });
  });

  it('is reported with its own error when the evaluation builds 1 item more than it can', () => {
    const evaluate = compileWithLimits(READ_ROWS, 1_000, 9);

    runComputation(limitsOf({ builtSize: 100 }), () => {
      expect(() => evaluate(formWithRows(10))).toThrow(ExpressionRejectedError);
      expect(isComputationStopped()).toBe(false);
    });
  });

  it('is reported with its own error when it is equal to the budget', () => {
    const evaluate = compileWithLimits(READ_ROWS, 8);

    runComputation(limitsOf({ steps: 8 }), () => {
      expect(() => evaluate(formWithRows(10))).toThrow(ExpressionRejectedError);
      expect(() => evaluate(formWithRows(10))).toThrow(ComputationTooLargeError);
    });
  });

  it('is reported with its own error for a list whose text is too long', () => {
    const evaluate = compileWithLimits('`${$form.files}`', 1_000, 10);

    runComputation(limitsOf({ builtSize: 100 }), () => {
      expect(() => evaluate({ $form: { files: ['a'.repeat(8), 'b'.repeat(8)] } })).toThrow(
        ExpressionRejectedError,
      );
      expect(isComputationStopped()).toBe(false);
    });
  });

  it.each([
    ['steps', 5, 1_000, { stepsLeft: 95 }],
    ['built size', 1_000, 5, { builtSizeLeft: 95 }],
  ])(
    'takes no more than its own limit of %s from the budget',
    (_, maxSteps, maxBuiltSize, budgetAfter) => {
      const evaluate = compileWithLimits(READ_ROWS, maxSteps, maxBuiltSize);

      runComputation(limitsOf({ steps: 100, builtSize: 100 }), () => {
        expect(() => evaluate(formWithRows(20))).toThrow(ExpressionRejectedError);
        expect(currentBudget()).toMatchObject(budgetAfter);
      });
    },
  );

  it.each([
    ['steps', limitsOf({ steps: 9 }), 10, 1_000, 9],
    ['built size', limitsOf({ builtSize: 9 }), 1_000, 10, 10],
  ])(
    'is not the reason when the evaluation uses exactly its own limit of %s and more than the budget',
    (_, limits, maxSteps, maxBuiltSize, rowCount) => {
      const evaluate = compileWithLimits(READ_ROWS, maxSteps, maxBuiltSize);

      runComputation(limits, () => {
        expect(() => evaluate(formWithRows(rowCount))).toThrow(ComputationTooLargeError);
      });
    },
  );

  it('takes no more than its own limit from the budget for a count without an end', () => {
    // The length of the list is no number that a count can bound.
    const endless = new Proxy([] as unknown[], {
      get: (target, key) => (key === 'length' ? Infinity : Reflect.get(target, key)),
    });
    const evaluate = compileWithLimits('$form.rows.includes("a")', 8);

    runComputation(limitsOf({ steps: 20 }), () => {
      expect(() => evaluate({ $form: { rows: endless } })).toThrow(ExpressionRejectedError);
      expect(currentBudget()?.stepsLeft).toBe(12);
    });
  });
});

describe('an evaluation inside another one', () => {
  /** The outer expression calls it, and it evaluates the inner expression. */
  const scopeWithInner = (inner: () => unknown, rowCount = 10) => ({
    ...formWithRows(rowCount),
    $fn: { inner },
  });

  it('uses the budget together with the outer evaluation', () => {
    const outer = compileExpression(
      '$form.rows.map(row => row).length + $fn.inner() + $form.rows.map(row => row).length',
      'strict',
    );
    const inner = () => (readRows(formWithRows(5)) as unknown[]).length;

    runComputation(limitsOf({ steps: 100 }), () => {
      expect(outer(scopeWithInner(inner))).toBe(25);
      // 11 steps for each `map` of the outer one, 1 for its call, and 6 for the inner one.
      expect(currentBudget()?.stepsLeft).toBe(100 - 11 - 1 - 6 - 11);
    });
    runComputation(limitsOf({ steps: 28 }), () => {
      expect(() => outer(scopeWithInner(inner))).toThrow(ComputationTooLargeError);
    });
    runComputation(limitsOf({ steps: 29 }), () => {
      expect(outer(scopeWithInner(inner))).toBe(25);
    });
  });

  it.each([
    ['returns another value', () => 0],
    [
      'throws another error',
      () => {
        throw new Error('hidden');
      },
    ],
  ])(
    'stops the outer evaluation when the host function catches the error and %s',
    (_, afterCatch) => {
      const outer = compileExpression('$fn.inner()', 'strict');
      const inner = () => {
        try {
          return readRows(formWithRows(10));
        } catch {
          return afterCatch();
        }
      };

      runComputation(limitsOf({ steps: 5 }), () => {
        expect(() => outer(scopeWithInner(inner))).toThrow(ComputationTooLargeError);
      });
    },
  );

  it('takes nothing from the limits of the outer evaluation, which goes on after it', () => {
    const inner = () => compileWithLimits('1', 10, 10)({});
    const outer = compileWithLimits(`$fn.inner() && ${READ_ROWS}.length`, 1_000, 1_000);

    runComputation(limitsOf({ steps: 100, builtSize: 100 }), () => {
      expect(outer(scopeWithInner(inner))).toBe(10);
      expect(currentBudget()?.builtSizeLeft).toBe(90);
    });
  });

  it('gives the budget no built size back when it runs after the outer evaluation built too much', () => {
    const inner = (readOuterRows: () => unknown) => {
      thrownBy(readOuterRows);
      return compileWithLimits('1', 10, 10)({});
    };
    const outer = compileWithLimits(`$fn.inner(() => ${READ_ROWS})`, 1_000, 5);

    runComputation(limitsOf({ steps: 100, builtSize: 100 }), () => {
      expect(() => outer({ ...formWithRows(20), $fn: { inner } })).toThrow(ExpressionRejectedError);
      expect(currentBudget()?.builtSizeLeft).toBe(95);
    });
  });

  it('gives the budget nothing back when it runs after a limit stopped the outer evaluation', () => {
    const outer = compileWithLimits('$fn.inner(() => $form.rows.map(row => row))', 8);
    const inner = (readOuterRows: () => unknown) => {
      thrownBy(readOuterRows);
      return readRows(formWithRows(2));
    };

    runComputation(limitsOf({ steps: 20 }), () => {
      expect(() => outer({ ...formWithRows(10), $fn: { inner } })).toThrow(ExpressionRejectedError);
      // 8 steps of the outer one, and 3 of the inner one.
      expect(currentBudget()?.stepsLeft).toBe(9);
    });
  });
});

describe('a computation inside another one', () => {
  it('uses a budget of its own, and the outer one goes on with its budget', () => {
    runComputation(limitsOf({ steps: 20 }), () => {
      readRows(formWithRows(10));

      runComputation(limitsOf({ steps: 5 }), () => {
        expect(() => readRows(formWithRows(10))).toThrow(ComputationTooLargeError);
      });

      expect(isComputationStopped()).toBe(false);
      expect(currentBudget()?.stepsLeft).toBe(9);
    });
  });

  it('has no budget when it has no limits', () => {
    runComputation(limitsOf({ steps: 5 }), () => {
      runComputation(undefined, () => {
        expect(currentBudget()).toBeUndefined();
        expect(readRows(formWithRows(10))).toHaveLength(10);
      });

      expect(currentBudget()?.stepsLeft).toBe(5);
    });
  });

  it('gives a function of an expression a count of its own, also without limits', () => {
    const isLong = compileExpression('value => value.length > 1', 'strict')({}) as (
      value: string,
    ) => boolean;
    const outer = compileExpression('$fn.otherForm()', 'strict');

    runComputation(limitsOf({ steps: 1 }), () => {
      const otherForm = () => runComputation(undefined, () => isLong('Ada'));

      expect(outer({ $fn: { otherForm } })).toBe(true);
      expect(isComputationStopped()).toBe(false);
    });
  });

  it('takes nothing from the budget of the evaluation that started it', () => {
    const outer = compileExpression('$fn.otherForm()', 'strict');
    const otherForm = () =>
      runComputation(limitsOf({ steps: 50 }), () => readRows(formWithRows(20)));

    runComputation(limitsOf({ steps: 10 }), () => {
      expect(outer({ $fn: { otherForm } })).toHaveLength(20);
      expect(currentBudget()?.stepsLeft).toBe(9);
    });
  });
});

describe('the message of an error with the policy strict', () => {
  const longText = 'a'.repeat(1_000_000);

  it.each([
    ['a long key of a missing value', '$form.missing[$form.text].name'],
    ['a long text on the right side of in', "'name' in $form.text"],
  ])('holds no complete text of the data for %s', (_, expression) => {
    const evaluate = compileExpression(expression, 'strict');

    const error = thrownBy(() => evaluate({ $form: { text: longText } }));

    expect(error).toBeInstanceOf(Error);
    expect((error as Error).message.length).toBeLessThan(1_100);
  });

  it('stays complete for a rejected expression, whose code the form reads', () => {
    const callsOtherForm = compileExpression('$fn.otherForm()', 'strict');
    const tooLong = `'${'a'.repeat(2_000)}'`;
    const otherForm = () => compileExpression(tooLong, 'strict')({});

    const error = thrownBy(() => callsOtherForm({ $fn: { otherForm } }));

    expect(error).toBeInstanceOf(ExpressionRejectedError);
    expect((error as Error).message).toContain(tooLong);
  });

  it('is the message of JavaScript when it is short', () => {
    const evaluate = compileExpression('$form.missing[$form.key].name', 'strict');

    expect(() => evaluate({ $form: { key: 'city' } })).toThrow(/reading 'city'/);
  });
});
