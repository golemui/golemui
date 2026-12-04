import { compile, operators, parse } from 'subscript/justin';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  checkParsedExpression,
  type ExpressionIssueCode,
  ExpressionRejectedError,
  READ_BINARY_OPERATORS,
  READ_UNARY_OPERATORS,
} from './check-expression';
import {
  compileWithRunLimits,
  EXPRESSION_RUN_LIMITS,
  type ExpressionRunLimits,
  LIMITED_OPERATOR_NAMES,
} from './expression-run-limits';
import { normalizeArrayIndexes } from './normalize-array-indexes';

// Read before the first compile of this file.
const ENGINE_OPERATOR_NAMES = Object.keys(operators);

const NO_LIMITS: ExpressionRunLimits = {
  maxSteps: Number.MAX_SAFE_INTEGER,
  maxBuiltSize: Number.MAX_SAFE_INTEGER,
};

const textOf = (length: number): string => 'a'.repeat(length);

const hostFunctions = {
  one: () => 1,
  pass: (value: unknown) => value,
  text: () => textOf(5000),
  list: () => [1, 2, 3],
  twice: (callback: () => unknown) => [callback(), callback()],
};

const scopeOf = ($form: Record<string, unknown> = {}): Record<string, unknown> => ({
  $form,
  $fn: hostFunctions,
  $log: () => undefined,
});

const compileStrict = (text: string, limits: ExpressionRunLimits = EXPRESSION_RUN_LIMITS) =>
  compileWithRunLimits(parse(normalizeArrayIndexes(text)), text, 'strict', limits);

/** The code of the limit that stops one evaluation, or undefined when it runs to the end. */
const stoppedBy = (
  text: string,
  scope: Record<string, unknown>,
  limits: ExpressionRunLimits = EXPRESSION_RUN_LIMITS,
): ExpressionIssueCode | undefined => {
  try {
    compileStrict(text, limits)(scope);
    return undefined;
  } catch (error) {
    if (error instanceof ExpressionRejectedError) {
      return error.issue.code;
    }
    throw error;
  }
};

/** The lowest limit with which an evaluation runs to the end. That limit is what it counts. */
const lowestLimit = (isStoppedAt: (limit: number) => boolean): number => {
  if (!isStoppedAt(0)) {
    return 0;
  }
  let stopped = 0;
  let passed = 1;
  while (isStoppedAt(passed)) {
    stopped = passed;
    passed *= 2;
  }
  while (passed - stopped > 1) {
    const middle = Math.floor((stopped + passed) / 2);
    if (isStoppedAt(middle)) {
      stopped = middle;
    } else {
      passed = middle;
    }
  }
  return passed;
};

/** The steps that one evaluation counts. */
const stepsOf = (text: string, $form: Record<string, unknown> = {}): number =>
  lowestLimit(
    (maxSteps) => stoppedBy(text, scopeOf($form), { ...NO_LIMITS, maxSteps }) !== undefined,
  );

/** The characters, list items and object keys that one evaluation counts as built. */
const builtOf = (text: string, $form: Record<string, unknown> = {}): number =>
  lowestLimit(
    (maxBuiltSize) => stoppedBy(text, scopeOf($form), { ...NO_LIMITS, maxBuiltSize }) !== undefined,
  );

describe('compileWithRunLimits', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe('steps of calls', () => {
    it('counts 1 step for a call of a host function', () => {
      expect(stepsOf('$fn.one()')).toBe(1);
      expect(stepsOf('$log(1)')).toBe(1);
      expect(stepsOf('$fn.one() + $fn.one()')).toBe(2);
    });

    it('counts 1 step for each call of a small arrow function', () => {
      const rows = [{ id: 1 }, { id: 2 }, { id: 3 }, { id: 4 }, { id: 5 }];

      // The call of `map`, and 5 calls of the arrow function.
      expect(stepsOf('$form.rows.map(row => row.id)', { rows })).toBe(6);
      // Each row calls `map` one time (5), and each inner arrow function runs 5 times (25). Each
      // call of the outer function counts 2, because it creates the inner function (10).
      expect(stepsOf('$form.rows.map(row => $form.rows.map(other => other.id))', { rows })).toBe(
        41,
      );
    });

    it('counts an arrow function that a host function calls while the evaluation runs', () => {
      // The call of `twice`, 2 calls of the arrow function, and 2 calls of `one`.
      expect(stepsOf('$fn.twice(() => $fn.one())')).toBe(5);
    });

    it('counts 1 more step for each 1000 characters of the text that a method is called on', () => {
      expect(stepsOf('$form.text.trim()', { text: textOf(999) })).toBe(1);
      expect(stepsOf('$form.text.trim()', { text: textOf(1000) })).toBe(2);
      expect(stepsOf('$form.text.toUpperCase()', { text: textOf(5999) })).toBe(6);
    });

    it('counts 1 more step for each 1000 items of the list that a method is called on', () => {
      const rows = Array.from({ length: 25_000 }, (_unused, id) => ({ id }));

      expect(stepsOf('$form.rows.slice(0, 1)', { rows })).toBe(26);
      expect(stepsOf('$form.rows.at(0)', { rows })).toBe(26);
      expect(stepsOf('$form.rows.slice(0, 1)', { rows: rows.slice(0, 999) })).toBe(1);
    });

    it('counts a typed array as a list', () => {
      expect(stepsOf('$form.bytes.slice(0, 1)', { bytes: new Uint8Array(25_000) })).toBe(26);
    });

    it('does not count an argument of a method that calls a function for each item', () => {
      const rows = [{ id: 1 }, { id: 2 }, { id: 3 }];
      const sevens = Array.from({ length: 10 }, () => 7);

      // `reduce` does not convert its second argument, so the list of 10 numbers costs nothing.
      expect(
        stepsOf('$form.rows.reduce((kept, row) => kept, $form.sevens)', { rows, sevens }),
      ).toBe(4);
    });

    it.each([
      '$form.rows.filter(row => row.id > 1)',
      '$form.rows.find(row => row.id > 5)',
      '$form.rows.some(row => row.id > 5)',
      '$form.rows.every(row => row.id > 0)',
    ])('does not count the arrow function of %s as a value that is converted', (text) => {
      const rows = [{ id: 1 }, { id: 2 }, { id: 3 }];

      // The call of the method, and 3 calls of the arrow function.
      expect(stepsOf(text, { rows })).toBe(4);
    });

    it.each([
      '$form.rows.every($form.toString)',
      '$form.rows.map($fn.one)',
      '$form.rows.filter($log)',
      '$form.rows.reduce($fn.pass)',
      // `find` and `some` stop at the first item. The method counts every item before it runs.
      '$form.rows.find($fn.one)',
      '$form.rows.some($fn.one)',
    ])('counts 1 step for each item in %s, whose function is no arrow function', (text) => {
      const rows = Array.from({ length: 1000 }, (_unused, id) => ({ id }));

      // The call (1), the read of the list (1), and the 1000 items.
      expect(stepsOf(text, { rows })).toBe(1002);
    });

    it('counts the items before the method calls a function that is no arrow function', () => {
      const called = vi.fn();
      const scope = { $form: { rows: [1, 2, 3] }, $fn: { called } };

      // The call (1) and the 3 items need 4 steps.
      expect(stoppedBy('$form.rows.map($fn.called)', scope, { ...NO_LIMITS, maxSteps: 3 })).toBe(
        'EXPRESSION_TOO_MANY_STEPS',
      );
      expect(called).not.toHaveBeenCalled();
    });

    it('counts no item for an arrow function in parentheses', () => {
      // The call of `map`, and 3 calls of the arrow function.
      expect(stepsOf('$form.rows.map((row => row))', { rows: [1, 2, 3] })).toBe(4);
    });

    it('counts 1 step for an optional call', () => {
      expect(stepsOf('$fn.one?.()')).toBe(1);
      // The call (1), and 5 for the text.
      expect(stepsOf('$form.text.trim?.()', { text: textOf(5000) })).toBe(6);
    });

    it('counts the text of a method call with the callee in parentheses or after ?.', () => {
      const text = textOf(5000);

      // The call (1), and 5 for the text.
      expect(stepsOf('($form.text.trim)()', { text })).toBe(6);
      expect(stepsOf('$form.text?.trim()', { text })).toBe(6);
    });

    it('throws the TypeError of a method that does not exist before it counts the call', () => {
      const evaluate = compileStrict('$form.text.missing()', { ...NO_LIMITS, maxSteps: 0 });

      expect(() => evaluate(scopeOf({ text: 'abc' }))).toThrow(TypeError);
    });

    it('reads a method one time, and throws the TypeError when it is not a function', () => {
      let reads = 0;
      const scope = {
        $fn: {
          get later() {
            reads += 1;
            // A second read would give a function.
            return reads === 1 ? undefined : (value: number) => value * 10;
          },
        },
      };
      let thrown: unknown;
      try {
        compileStrict('$fn.later(4)', { ...NO_LIMITS, maxSteps: 0 })(scope);
      } catch (error) {
        thrown = error;
      }

      expect(thrown).toBeInstanceOf(TypeError);
      expect((thrown as Error).message).toBe('later is not a function');
      expect(reads).toBe(1);
    });

    it('passes no argument to a function that is called without an argument', () => {
      const scope = { $fn: { count: (...values: unknown[]) => values.length } };

      expect(compileStrict('$fn.count()')(scope)).toBe(0);
    });

    it('counts the calls that come after a method of a list with a number argument', () => {
      // The call of `slice` and the call of `one`. A number argument has no length to count.
      expect(stepsOf('[$form.list.slice(1), $fn.one()]', { list: [1, 2, 3] })).toBe(2);
    });
  });

  describe('steps of one call of an arrow function', () => {
    const TEN = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];

    /** The steps of one call of the arrow function, which `map` calls 10 times. */
    const stepsOfOneCall = (arrowFunction: string, ten: unknown[] = TEN): number =>
      (stepsOf(`$form.ten.map(${arrowFunction})`, { ten }) - 1) / 10;

    /**
     * The same for an arrow function inside one more arrow function, which runs one time. The 4
     * other steps: the two calls of `map`, and 2 for the outer function, which creates the inner
     * one.
     */
    const stepsOfOneInnerCall = (arrowFunction: string): number =>
      (stepsOf(`$form.one.map(outer => $form.ten.map(${arrowFunction}))`, { ten: TEN, one: [0] }) -
        4) /
      10;

    it('counts 1 step for a function of up to 7 units, and 1 more for each 8 units', () => {
      // 1 parameter, and 6, 7, 14 and 15 literals.
      expect(stepsOfOneCall('a => (1, 1, 1, 1, 1, 1)')).toBe(1);
      expect(stepsOfOneCall('a => (1, 1, 1, 1, 1, 1, 1)')).toBe(2);
      expect(stepsOfOneCall('a => (1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1)')).toBe(2);
      expect(stepsOfOneCall('a => (1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1)')).toBe(3);
    });

    it('counts 1 unit for each parameter', () => {
      expect(stepsOfOneCall('(a, b, c, d, e, f) => 1')).toBe(1);
      expect(stepsOfOneCall('(a, b, c, d, e, f, g) => 1')).toBe(2);
    });

    it('counts 1 unit for a name inside one arrow function', () => {
      // 1 parameter and 6 names. The commas of the sequence count nothing.
      expect(stepsOfOneCall('a => (z, z, z, z, z, z)')).toBe(1);
      expect(stepsOfOneCall('a => (z, z, z, z, z, z, z)')).toBe(2);
      expect(stepsOfOneCall('a => ($form, $form, $form, $form, $form, $form, $form)')).toBe(2);
    });

    it('counts 1 unit for a name for each arrow function around it', () => {
      // 1 parameter, and 2 units for each name.
      expect(stepsOfOneInnerCall('a => (z, z, z)')).toBe(1);
      expect(stepsOfOneInnerCall('a => (z, z, z, z)')).toBe(2);
      // A parameter of the outer function is such a name too.
      expect(stepsOfOneInnerCall('a => (outer, outer, outer, outer)')).toBe(2);
    });

    it('counts 1 unit for a parameter that the function reads, at any depth', () => {
      expect(stepsOfOneInnerCall('a => (a, a, a, a, a, a)')).toBe(1);
      expect(stepsOfOneInnerCall('(a, b) => (a, b, a, b, a)')).toBe(1);
      expect(stepsOfOneInnerCall('(...rest) => (rest, rest, rest, rest, rest, rest)')).toBe(1);
      expect(stepsOfOneInnerCall('(a, ...rest) => (rest, rest, rest, rest, rest)')).toBe(1);
    });

    it('counts a parameter that the engine does not bind as a name outside the function', () => {
      // The engine binds a plain name, and a rest parameter in the last place. The body reads
      // any other name through the 2 arrow functions around it, for 2 units each.
      expect(stepsOfOneInnerCall('(...rest, last) => (rest, rest, rest)')).toBe(2);
      expect(stepsOfOneInnerCall('(a = 1) => (a, a, a, a)')).toBe(2);
      expect(stepsOfOneInnerCall('({ a }) => (a, a, a, a)')).toBe(2);
      expect(stepsOfOneInnerCall('[a] => (a, a, a, a)')).toBe(2);
    });

    it('counts 1 unit for each property read of a chain', () => {
      const nested = TEN.map(() => ({ b: { c: { d: 1 } } }));

      // 1 parameter, the name `a` two times, and 5 reads of a property: 8 units.
      expect(stepsOfOneCall('a => (a.b.c.d, a.b.c)', nested)).toBe(2);
    });

    it('counts no unit for a property name, for a group and for an empty slot', () => {
      const nested = TEN.map(() => ({ b: { c: { d: { e: { f: 1 } } } } }));

      // 1 parameter, 5 reads of a property, and the name `a`.
      expect(stepsOfOneCall('a => a.b.c.d.e.f', nested)).toBe(1);
      expect(stepsOfOneInnerCall('a => a?.b?.c?.d?.e?.f')).toBe(1);
      expect(stepsOfOneCall('a => ((((((((((1))))))))))')).toBe(1);
      // 1 parameter, 3 for the list, and 3 literals. The 2 empty slots count nothing.
      expect(stepsOfOneCall('a => [1, , 1, , 1]')).toBe(1);
    });

    it('counts 3 units for a list literal and for an object literal', () => {
      // 1 parameter, 3 for the list, and 3 or 4 literals.
      expect(stepsOfOneCall('a => [1, 1, 1]')).toBe(1);
      expect(stepsOfOneCall('a => [1, 1, 1, 1]')).toBe(2);
      // 1 parameter, and 3 for each empty list or object.
      expect(stepsOfOneCall('a => ([], [])')).toBe(1);
      expect(stepsOfOneCall('a => ([], [], 1)')).toBe(2);
      expect(stepsOfOneCall('a => ({}, {})')).toBe(1);
      expect(stepsOfOneCall('a => ({}, {}, 1)')).toBe(2);
      // A read `a[0]` is no list: 1 parameter, and 3 for each read.
      expect(stepsOfOneCall('a => (a[0], a[0])')).toBe(1);
      expect(stepsOfOneCall('a => (a[0], a[0], 1)')).toBe(2);
    });

    it('counts 2 units for each key of an object literal, next to its value', () => {
      // 1 parameter, 3 for the object, and 3 for the key with its value.
      expect(stepsOfOneCall('a => ({ k: 1 })')).toBe(1);
      expect(stepsOfOneCall('a => ({ k: 1, l: 1 })')).toBe(2);
      // With 1 literal more: 8 units.
      expect(stepsOfOneCall('a => (1, { k: 1 })')).toBe(2);
      // The name of a key is no read of a name: the same 7 units inside 2 arrow functions.
      expect(stepsOfOneInnerCall('a => ({ k: 1 })')).toBe(1);
      // A key in the short form reads the name: 1 parameter, 3 for the object, and 2 times 3.
      expect(stepsOfOneCall('a => ({ a })')).toBe(1);
      expect(stepsOfOneCall('a => ({ a, a })')).toBe(2);
      expect(stepsOfOneCall('a => (1, { a })')).toBe(2);
      // A computed key has the units of the list that the engine builds for it: 1 parameter, 3
      // for the object, 2 for the key, 4 for `[a]`, and the value are 11 units. The engine
      // converts that list to a text, which counts 1 more step in each call.
      expect(stepsOfOneCall('a => ({ [a]: 1 })')).toBe(3);
      // With 12 units for `[a + a + a + a + a]`, the function has 19 units.
      expect(stepsOfOneCall('a => ({ [a + a + a + a + a]: 1 })')).toBe(4);
      // 1 parameter, 3 for the object, and 2 for each spread with its name.
      expect(stepsOfOneCall('a => ({ ...a })')).toBe(1);
      expect(stepsOfOneCall('a => ({ ...a, ...a })')).toBe(2);
    });

    it('counts a key in quotes and a number key as a key that is a name', () => {
      // 1 parameter, 3 for the object, and 3 for the key with its value.
      expect(stepsOfOneCall("a => ({ 'k': 1 })")).toBe(1);
      expect(stepsOfOneCall('a => ({ 1: 1 })')).toBe(1);
      // 13 units.
      expect(stepsOfOneCall("a => ({ 'k': 1, 'l': 1, 'm': 1 })")).toBe(2);
    });

    it('counts 8 units for an arrow function inside the function', () => {
      // 1 parameter, and 8 for the inner function that each call creates.
      expect(stepsOfOneCall('a => b => 1')).toBe(2);
      // The body of the inner function counts when that function is called.
      expect(stepsOfOneCall('a => b => (z, z, z, z, z, z, z, z, z, z, z, z)')).toBe(2);
      // With 6 and 7 literals more: 15 and 16 units.
      expect(stepsOfOneCall('a => (b => 1, 1, 1, 1, 1, 1, 1)')).toBe(2);
      expect(stepsOfOneCall('a => (b => 1, 1, 1, 1, 1, 1, 1, 1)')).toBe(3);
    });

    it('counts the units of a call, of a condition and of a template', () => {
      // 1 parameter, the call, the read of `one` and the name `$fn`: 4 units. The call counts 1.
      expect(stepsOfOneCall('a => $fn.one()')).toBe(2);
      // 1 parameter, the `+`, and 2 conditions of 4 units: 10 units.
      expect(stepsOfOneCall('a => (a ? 1 : 2) + (a ? 1 : 2)')).toBe(2);
      expect(stepsOfOneCall('a => a ? 1 : 2')).toBe(1);
      // 1 parameter, the template, 3 names and the 4 texts around them: 9 units.
      expect(stepsOfOneCall('a => `${a}${a}${a}`')).toBe(2);
    });

    it('counts the steps of an arrow function that a host function calls', () => {
      // The call of `twice`, and 2 calls of a function of 10 units: 3 for the list and 7 literals.
      expect(stepsOf('$fn.twice(() => [1, 1, 1, 1, 1, 1, 1])')).toBe(5);
    });

    it('counts a name inside 7 arrow functions as 7 units', () => {
      const sevenFunctionsAround = (body: string): string =>
        `[[0]].map(l=>l.map(a=>l.map(b=>l.map(c=>l.map(d=>l.map(e=>l.map(f=>(${body}))))))))`;
      const thirtyNames = Array.from({ length: 30 }, () => 'z').join(',');

      // The inner function runs one time. With 1 name it has 8 units (2 steps), and with 30
      // names it has 211 units (27 steps).
      expect(stepsOf(sevenFunctionsAround(thirtyNames)) - stepsOf(sevenFunctionsAround('z'))).toBe(
        25,
      );
    });
  });

  describe('steps of a value that is only passed on', () => {
    const $form = {
      photo: textOf(2_000_000),
      rows: Array.from({ length: 25_000 }, (_unused, id) => ({ id })),
      total: 3,
    };

    it.each([
      "$form.photo ? 'Change' : 'Upload'",
      '!$form.photo',
      '$form.photo && 1',
      '$form.photo || 1',
      '$form.photo ?? 1',
      'typeof $form.photo',
      'void $form.photo',
      '$form.photo.length',
      '$form.rows.length',
      '$form.rows[0]',
      '$form.rows?.[0]',
      '[$form.photo, $form.rows]',
      '({ photo: $form.photo })',
      "$form.photo === ''",
      "$form.photo == ''",
      '$form.photo == null',
      '$form.rows != null',
      '$form.rows === $form.rows',
      '$form.rows == $form.rows',
      '$form.total * 2 + 1 > $form.total',
    ])('counts no step for %s', (text) => {
      expect(stepsOf(text, $form)).toBe(0);
    });

    it('counts only the call when a host function gets a long text', () => {
      expect(stepsOf('$fn.pass($form.photo)', $form)).toBe(1);
    });
  });

  describe('steps of a text that an operator reads', () => {
    const $form = { long: textOf(5000), same: textOf(5000), short: textOf(3000) };

    it.each(['===', '!==', '==', '!='])(
      'counts 1 step for each 1000 characters when %s compares two texts of one length',
      (operator) => {
        expect(stepsOf(`$form.long ${operator} $form.same`, $form)).toBe(5);
        // Two texts of different lengths are not equal, and no character is read.
        expect(stepsOf(`$form.long ${operator} $form.short`, $form)).toBe(0);
      },
    );

    it.each(['<', '>', '<=', '>='])(
      'counts 1 step for each 1000 characters of the shorter text when %s compares two texts',
      (operator) => {
        expect(stepsOf(`$form.long ${operator} $form.same`, $form)).toBe(5);
        expect(stepsOf(`$form.long ${operator} $form.short`, $form)).toBe(3);
      },
    );

    it.each([
      '$form.digits * 1',
      '1 * $form.digits',
      '$form.digits / 1',
      '$form.digits % 7',
      '$form.digits - 1',
      '$form.digits ** 1',
      '$form.digits | 0',
      '$form.digits & 1',
      '$form.digits ^ 1',
      '$form.digits << 1',
      '$form.digits >> 1',
      '$form.digits >>> 1',
      '-$form.digits',
      '+$form.digits',
      '~$form.digits',
    ])('counts 1 step for each 100 characters of a text that %s converts to a number', (text) => {
      expect(stepsOf(text, { digits: '1'.repeat(5000) })).toBe(50);
    });

    it.each(['<', '>', '<=', '>=', '==', '!='])(
      'counts 1 step for each 100 characters of a text that %s compares with a number',
      (operator) => {
        expect(stepsOf(`$form.digits ${operator} 5`, { digits: '1'.repeat(5000) })).toBe(50);
        expect(stepsOf(`5 ${operator} $form.digits`, { digits: '1'.repeat(5000) })).toBe(50);
      },
    );

    it('counts a text that == compares with a list as a text that is read', () => {
      // The list becomes the text "7,7" (2 steps). JavaScript then compares two texts (5 steps).
      expect(stepsOf('$form.long == $form.pair', { ...$form, pair: [7, 7] })).toBe(7);
    });

    it('counts no step when == compares a text with null or undefined', () => {
      expect(stepsOf('$form.empty == $form.long', { ...$form, empty: null })).toBe(0);
      expect(stepsOf('$form.none == $form.long', $form)).toBe(0);
    });

    it('counts a text that == compares with a function as a text that is read', () => {
      // The function becomes a text (1 step). JavaScript then compares two texts (5 steps).
      expect(stepsOf('$fn.one == $form.long', $form)).toBe(6);
    });

    it('counts a long text that the expression writes and converts to a number', () => {
      expect(stepsOf(`'${'1'.repeat(250)}' * 1`)).toBe(2);
      expect(stepsOf(`'${'1'.repeat(99)}' * 1`)).toBe(0);
    });

    it('counts 1 step for each 1000 characters of a text that is a property key', () => {
      const record = { a: 1 };

      expect(stepsOf('$form.record[$form.long]', { ...$form, record })).toBe(5);
      expect(stepsOf('$form.record?.[$form.long]', { ...$form, record })).toBe(5);
      expect(stepsOf('$form.long in $form.record', { ...$form, record })).toBe(5);
      // The engine converts a list of 1 item that holds the computed key: 1 more step.
      expect(stepsOf('({ [$form.long]: 1 })', $form)).toBe(6);
    });

    it('counts the text of a template two times: as a part and as the text that it builds', () => {
      // The part has 5000 characters (5 steps), and the template writes 5001 characters (5 steps).
      expect(stepsOf('`${$form.long}!`', $form)).toBe(10);
      expect(stepsOf('`${$form.total} items`', { total: 3 })).toBe(0);
    });

    it('counts the text of a template before the engine writes it', () => {
      const join = vi.spyOn(Array.prototype, 'join');
      const long = textOf(5000);

      expect(
        stoppedBy('`${$form.long}${$form.long}`', scopeOf({ long }), {
          ...NO_LIMITS,
          maxBuiltSize: 9999,
        }),
      ).toBe('EXPRESSION_BUILDS_TOO_MUCH');
      // No call of `join` got the two texts, so no text of 10000 characters exists.
      const joined: unknown[] = join.mock.contexts;
      expect(joined.some((list) => Array.isArray(list) && list.includes(long))).toBe(false);
    });

    it('measures each part of a template as the engine writes it', () => {
      const $form = { none: null, total: 1.5, yes: true, pair: [1, [2, null]], record: { a: 1 } };

      // No text for `null` and `undefined`.
      expect(builtOf('`${$form.none}${$form.missing}`', $form)).toBe(0);
      expect(builtOf('`${$form.total}${$form.yes}`', $form)).toBe(7);
      // The list counts its text `1,2,` as a part, and the template counts it again.
      expect(builtOf('`${$form.pair}`', $form)).toBe(8);
      expect(builtOf('`${$form.record}`', $form)).toBe(15);
    });
  });

  describe('steps of a list that is converted to a text', () => {
    const sevens = Array.from({ length: 10 }, () => 7);
    const $form = { sevens, record: { a: 1 }, total: 1.5 };

    it.each([
      '$form.sevens == 1',
      '$form.sevens != 1',
      '1 == $form.sevens',
      '$form.sevens < 1',
      '$form.sevens * 1',
      '-$form.sevens',
      "$form.sevens + ''",
      "'' + $form.sevens",
      '`${$form.sevens}`',
      '$form.record[$form.sevens]',
      '$form.sevens in $form.record',
    ])('counts 1 step for each item in %s', (text) => {
      expect(stepsOf(text, $form)).toBe(10);
    });

    it.each([
      '$form.sevens == $form.sevens',
      '$form.sevens == $form.record',
      '$form.sevens == null',
      '$form.sevens === 1',
      '$form.sevens !== 1',
      '$form.sevens && 1',
      '!$form.sevens',
    ])('counts no step for %s, which converts no list', (text) => {
      expect(stepsOf(text, $form)).toBe(0);
    });

    it('counts 1 step for an object that is not a list and is converted', () => {
      const dates = { start: new Date(2026, 0, 1), end: new Date(2026, 0, 2), record: { a: 1 } };

      expect(stepsOf("$form.start + ''", dates)).toBe(1);
      expect(stepsOf("$form.start == 'x'", dates)).toBe(1);
      expect(stepsOf('`${$form.start}`', dates)).toBe(1);
      expect(stepsOf('$form.record[$form.start]', dates)).toBe(1);
      expect(stepsOf('$form.start < $form.end', dates)).toBe(2);
      expect(stepsOf('$form.record * 1', dates)).toBe(1);
      expect(stepsOf("$fn.one + ''", dates)).toBe(1);
      // Two objects are compared without a conversion.
      expect(stepsOf('$form.start == $form.end', dates)).toBe(0);
      expect(stepsOf('$form.start === $form.end', dates)).toBe(0);
    });

    it('counts 1 step for each object in the list that is not a list', () => {
      expect(stepsOf("$form.items == 'x'", { items: [{ a: 1 }, new Date(0)] })).toBe(2);
    });

    it('counts a list that a method of a text or of a number converts', () => {
      // The call, and the 10 numbers of the list.
      expect(stepsOf("'abc'.slice($form.sevens)", $form)).toBe(11);
      expect(stepsOf('$form.total.toFixed($form.sevens)', $form)).toBe(11);
    });

    it('counts 1 step for each 100 characters of a text argument that a method reads as a number', () => {
      const digits = `${'0'.repeat(4999)}2`;

      // The call (1) and the argument (50).
      expect(stepsOf("'abc'.slice($form.digits)", { digits })).toBe(51);
      expect(stepsOf("'abc'.at($form.digits)", { digits })).toBe(51);
      expect(stepsOf('$form.total.toFixed($form.digits)', { digits, total: 1.5 })).toBe(51);
      expect(stepsOf('$form.three.at($form.digits)', { digits, three: [1, 2, 3] })).toBe(51);
      expect(stepsOf('$form.three.slice(0, $form.digits)', { digits, three: [1, 2, 3] })).toBe(51);
    });

    it('counts 1 step for each 1000 characters of the text that the list gives', () => {
      const words = Array.from({ length: 4 }, () => textOf(500));

      // The 4 items, and 2 for the 2000 characters and 3 commas.
      expect(stepsOf("$form.words == 'x'", { words })).toBe(6);
    });

    it.each([
      ['null', null],
      ['undefined', undefined],
      ['an empty text', ''],
    ])('counts 1 step for an item that is %s, which writes no text', (_name, item) => {
      const items = Array.from({ length: 5000 }, () => item);

      // The call (1), the read of the list (5), and the 5000 items. The text is empty.
      expect(stepsOf("$form.items.join('')", { items })).toBe(5006);
      // The 5000 items, and 4 for the 4999 commas of the text.
      expect(stepsOf("$form.items == 'x'", { items })).toBe(5004);
    });

    it('counts the items of a list before it reads them', () => {
      const read = vi.fn(() => 'a');
      const item = { toString: read };

      expect(
        stoppedBy("$form.items == 'x'", scopeOf({ items: [item, item, item] }), {
          ...NO_LIMITS,
          maxSteps: 2,
        }),
      ).toBe('EXPRESSION_TOO_MANY_STEPS');
      expect(read).not.toHaveBeenCalled();
    });

    it('stops the read of the items when their text is over the built size that is left', () => {
      const read = vi.fn(() => 'abcd');
      const item = { toString: read };
      const limits = { ...NO_LIMITS, maxBuiltSize: 6 };

      expect(
        stoppedBy("$form.items.join('')", scopeOf({ items: [item, item, item, item] }), limits),
      ).toBe('EXPRESSION_BUILDS_TOO_MUCH');
      // The text has 8 characters after the second item, so the other 2 items are not read.
      expect(read).toHaveBeenCalledTimes(2);

      read.mockClear();
      expect(
        stoppedBy(
          "$form.items.join('')",
          scopeOf({
            items: [
              [item, item],
              [item, item],
            ],
          }),
          limits,
        ),
      ).toBe('EXPRESSION_BUILDS_TOO_MUCH');
      // The inner list gives 9 characters with its comma, so the second inner list is not read.
      expect(read).toHaveBeenCalledTimes(2);
    });

    it('reads every item of a list with the warn policy after the warning', () => {
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
      const read = vi.fn(() => 'abcd');
      const item = { toString: read };
      const text = "$form.items.join('')";
      const evaluate = compileWithRunLimits(parse(text), text, 'warn', {
        ...NO_LIMITS,
        maxBuiltSize: 6,
      });

      expect(evaluate(scopeOf({ items: [item, item, item, item] }))).toBe('abcdabcdabcdabcd');
      expect(warn).toHaveBeenCalledTimes(1);
    });

    it('counts 1 more step for an item that is a list for each list around it', () => {
      // The 5000 items, and 1 more for each one, because the list `items` is around it.
      expect(
        stepsOf("$form.items.join('')", { items: Array.from({ length: 5000 }, () => []) }),
      ).toBe(10_006);
      // The item of `chain` (1 + 1), the item of the list inside it (1 + 2), and the item of the
      // next one (1 + 3).
      expect(stepsOf("$form.chain == 'x'", { chain: [[[[]]]] })).toBe(9);
    });

    it('counts the items of the lists inside the list', () => {
      // The 2 items of `nested` (2 + 2), the items 1, 2 and 3 (3), the list `[4, 5]` (1 + 2),
      // and its 2 items.
      expect(
        stepsOf("$form.nested == 'x'", {
          nested: [
            [1, 2],
            [3, [4, 5]],
          ],
        }),
      ).toBe(12);
    });

    it('counts a list each time when the list holds it more than one time', () => {
      const inner = [7, 7, 7];

      // 4 times: the item (1 + 1) and its 3 numbers.
      expect(stepsOf("$form.outer == 'x'", { outer: [inner, inner, inner, inner] })).toBe(20);
    });

    it('counts an inner list again in each conversion', () => {
      const outer = [[7, 7, 7]];

      // The item (1 + 1) and its 3 numbers, for each of the 2 conversions.
      expect(stepsOf("[$form.outer == 'x', $form.outer == 'x']", { outer })).toBe(10);
    });

    it('stops a list that is nested deep', () => {
      // The inner lists count 1 + 2 + ... + 1999 for the lists around them.
      const deep: unknown = JSON.parse('['.repeat(2000) + ']'.repeat(2000));

      expect(stoppedBy("$form.deep == 'x'", scopeOf({ deep }))).toBe('EXPRESSION_TOO_MANY_STEPS');
    });

    it('ends for a list that holds itself', () => {
      const cycle: unknown[] = [1, 2];
      cycle.push(cycle);

      // The 3 items, and 1 more for the item that is a list.
      expect(stepsOf("$form.cycle == 'x'", { cycle })).toBe(4);
      expect(compileStrict("$form.cycle == '1,2,'")(scopeOf({ cycle }))).toBe(true);
      // The same, and the call of `one`.
      expect(stepsOf("$form.cycle == 'x' || $fn.one()", { cycle })).toBe(5);
    });

    it('measures the text of a list as JavaScript writes it', () => {
      const cycle: unknown[] = [1, 2];
      cycle.push(cycle);
      const nested = [
        [1, 2],
        [3, 4],
      ];

      // "7" has no separator.
      expect(builtOf("$form.single == 'x'", { single: [7] })).toBe(1);
      // "1,2,3,4"
      expect(builtOf("$form.nested == 'x'", { nested })).toBe(7);
      // "1,2,": a list inside itself is an empty text.
      expect(builtOf("$form.cycle == 'x'", { cycle })).toBe(4);
    });

    it('measures a list that holds a list around it, in each place where the list is', () => {
      const holder: unknown[] = [];
      const pair: unknown[] = [holder, textOf(1000)];
      holder.push(pair);
      const root = [pair, holder];

      // Inside `pair`, `holder` writes no text. As the second item of `root`, `holder` writes
      // the text of `pair`.
      expect(String(root)).toHaveLength(2003);
      expect(builtOf("$form.root == 'x'", { root })).toBe(2003);
    });

    it('measures a list that the function of its item converts as an empty text', () => {
      const form: { list?: unknown } = {};
      form.list = compileStrict('[{ toString: () => `<${$form.list}>` }]')(scopeOf(form));

      // JavaScript writes the list as an empty text inside the conversion of the list.
      expect(compileStrict("'' + $form.list")(scopeOf(form))).toBe('<>');
      expect(compileStrict('$form.list.join()')(scopeOf(form))).toBe('<>');
      expect(compileStrict('`${$form.list}`')(scopeOf(form))).toBe('<>');
    });

    it('measures a list again after a host function catches an error of its measure', () => {
      const swallow = (callback: () => unknown): unknown => {
        try {
          return callback();
        } catch {
          return 'caught';
        }
      };
      const text = "[$fn.swallow(() => $form.flaky == 'x'), $form.flaky == 'x']";
      const isStoppedAt = (maxBuiltSize: number): boolean => {
        let reads = 0;
        // The first read of the item throws, in the measure of the first comparison.
        const flaky = new Proxy([textOf(1000)], {
          get: (target, key, receiver) => {
            if (key === '0') {
              reads += 1;
              if (reads === 1) {
                throw new RangeError('The first read fails.');
              }
            }
            return Reflect.get(target, key, receiver) as unknown;
          },
        });
        const scope = { $form: { flaky }, $fn: { swallow } };
        return stoppedBy(text, scope, { ...NO_LIMITS, maxBuiltSize }) !== undefined;
      };

      // The 2 items of the list literal, and the text of the second comparison.
      expect(lowestLimit(isStoppedAt)).toBe(1002);
    });

    it('counts the numbers of a typed array', () => {
      expect(stepsOf("$form.bytes == 'x'", { bytes: new Uint8Array(10) })).toBe(10);
    });

    it('measures an item whose conversion throws as an empty text', () => {
      const throwing = {
        toString: () => {
          throw new RangeError('This item has no text.');
        },
      };

      // The conversion of the engine throws the error of the item, not the measure.
      expect(() => compileStrict("$form.items == 'x'")(scopeOf({ items: [throwing] }))).toThrow(
        RangeError,
      );

      const swallow = (callback: () => unknown): unknown => {
        try {
          return callback();
        } catch {
          return 'caught';
        }
      };
      const scope = { $form: { items: [throwing], text: 'abc' }, $fn: { swallow } };
      const text = "[$fn.swallow(() => $form.items == 'x'), $form.text + $form.text]";

      // A host function catches the error. The item counts 0, "abcabc" 6, and the list 2.
      expect(
        lowestLimit(
          (maxBuiltSize) => stoppedBy(text, scope, { ...NO_LIMITS, maxBuiltSize }) !== undefined,
        ),
      ).toBe(8);
    });

    it('converts no item after an item whose conversion reaches the limit', () => {
      let conversions = 0;
      const counted = {
        toString: () => {
          conversions += 1;
          return 'x';
        },
      };
      // The function of the first item counts 2 steps for its call, and its `map` passes the
      // limit.
      const evaluate = compileStrict(
        "[{ toString: () => $form.rows.map(row => row).length + '' }, $form.counted] == 'x'",
        { ...NO_LIMITS, maxSteps: 4 },
      );

      expect(() => evaluate(scopeOf({ rows: [1, 2, 3], counted }))).toThrow(
        ExpressionRejectedError,
      );
      expect(conversions).toBe(0);
    });
  });

  describe('steps of a search', () => {
    it('counts the product of the two lengths for a search of a text in a text', () => {
      const $form = { text: textOf(100_000), searched: 'b'.repeat(20) };

      // The call (1), the text (100), and 100000 x 20 / 2000 for the search (1000).
      expect(stepsOf('$form.text.includes($form.searched)', $form)).toBe(1101);
      expect(stepsOf('$form.text.indexOf($form.searched)', $form)).toBe(1101);
    });

    it('counts the search before it runs', () => {
      // V8 needs about 36 seconds for this one search.
      const $form = { text: textOf(1_000_000), searched: `${textOf(250_000)}b${textOf(250_000)}` };

      expect(stoppedBy('$form.text.includes($form.searched)', scopeOf($form))).toBe(
        'EXPRESSION_TOO_MANY_STEPS',
      );
    });

    it('counts a list that is the searched text of a text', () => {
      const $form = { text: textOf(100_000), sevens: Array.from({ length: 10 }, () => 7) };

      // The call (1), the text (100), the 10 numbers, and 100000 x 19 / 2000 for the search (950).
      expect(stepsOf('$form.text.includes($form.sevens)', $form)).toBe(1061);
    });

    it('does not count the searched text of a text as a text that is converted to a number', () => {
      const $form = { text: textOf(100_000), searched: 'b'.repeat(5000) };

      // The call (1), the text (100), and 100000 x 5000 / 2000 for the search (250000).
      expect(stepsOf('$form.text.includes($form.searched)', $form)).toBe(250_101);
      expect(stepsOf('$form.text.indexOf($form.searched)', $form)).toBe(250_101);
      expect(stepsOf('$form.text.lastIndexOf($form.searched)', $form)).toBe(250_101);
    });

    it('counts no search for a searched text that is longer than the text', () => {
      // The call (1). JavaScript does not search.
      expect(stepsOf("'abc'.includes($form.long)", { long: textOf(5000) })).toBe(1);
      // The searched text has the length of the text: the call (1), the text (5), and
      // 5000 x 5000 / 2000 for the search (12500).
      expect(
        stepsOf('$form.long.includes($form.same)', { long: textOf(5000), same: textOf(5000) }),
      ).toBe(12_506);
    });

    it('counts the start index of a search as a value that is converted to a number', () => {
      const digits = '0'.repeat(5000);

      // The call (1), and the 5000 digits of the start index (50).
      expect(stepsOf("'abc'.indexOf('b', $form.digits)", { digits })).toBe(51);
      expect(stepsOf('$form.three.indexOf(1, $form.digits)', { digits, three: [1, 2, 3] })).toBe(
        51,
      );
      expect(stepsOf('$form.three.includes(1, $form.digits)', { digits, three: [1, 2, 3] })).toBe(
        51,
      );
    });

    it('does not count the searched value of a list as a value that is converted', () => {
      const row = Array.from({ length: 1000 }, (_unused, id) => id);
      const $form = { rows: [row, row, row], row, record: { a: 1 } };

      // The call (1). JavaScript compares the searched value with each item and converts nothing.
      expect(stepsOf('$form.rows.indexOf($form.row)', $form)).toBe(1);
      expect(stepsOf('$form.rows.includes($form.row)', $form)).toBe(1);
      expect(stepsOf('$form.rows.lastIndexOf($form.row)', $form)).toBe(1);
      expect(stepsOf('$form.rows.includes($form.record)', $form)).toBe(1);
    });

    it('runs a search of each row in rows that are lists to the end', () => {
      const rows = Array.from({ length: 1000 }, (_unused, id) =>
        Array.from({ length: 1000 }, (_unused2, item) => id + item),
      );
      const text = '$form.rows.filter((row, index) => $form.rows.indexOf(row) === index).length';

      expect(compileStrict(text)(scopeOf({ rows }))).toBe(1000);
    });

    it('counts 1 step for each 200 items of a list that a method searches', () => {
      const rows = Array.from({ length: 25_000 }, (_unused, id) => ({ id }));

      // The call (1), and 25000 / 200 for the search (125).
      expect(stepsOf('$form.rows.includes(5)', { rows })).toBe(126);
      expect(stepsOf('$form.rows.indexOf(5)', { rows })).toBe(126);
      expect(stepsOf('$form.rows.lastIndexOf(5)', { rows })).toBe(126);
      expect(stepsOf('$form.bytes.includes(5)', { bytes: new Uint8Array(25_000) })).toBe(126);
      // The call (1). 199 / 200 rounds down to 0.
      expect(stepsOf('$form.rows.includes(5)', { rows: rows.slice(0, 199) })).toBe(1);
      expect(stepsOf('$form.rows.includes(5)', { rows: rows.slice(0, 200) })).toBe(2);
    });

    it('counts the length of the searched text for each item of a list', () => {
      const ids = Array.from({ length: 5000 }, () => textOf(36));

      // The call (1), the list (25), and 5000 x 36 / 1000 for the text (180).
      expect(stepsOf('$form.ids.includes($form.id)', { ids, id: 'b'.repeat(36) })).toBe(206);
      expect(stepsOf('$form.ids.indexOf($form.id)', { ids, id: 'b'.repeat(36) })).toBe(206);
      // The call (1). 3 x 1 / 1000 rounds down to 0.
      expect(stepsOf("$form.words.includes('b')", { words: ['a', 'b', 'c'] })).toBe(1);
    });

    it('counts no search for an argument of a method of a text that is not a text', () => {
      const text = textOf(4000);

      // The call (1) and the text (4).
      expect(stepsOf('$form.text.slice(0, 1)', { text })).toBe(5);
      // The call (1), the text (4), the object (1), and the call of `one` (1).
      expect(
        stepsOf('[$form.text.slice($form.record), $fn.one()]', { text, record: { a: 1 } }),
      ).toBe(7);
    });
  });

  describe('steps of join', () => {
    const sevens = Array.from({ length: 10 }, () => 7);
    const words = Array.from({ length: 4 }, () => textOf(500));

    it('counts 1 step for each item', () => {
      expect(stepsOf("$form.sevens.join(',')", { sevens })).toBe(11);
      expect(stepsOf('$form.sevens.join()', { sevens })).toBe(11);
    });

    it('counts 1 step for each 1000 characters of the text that it writes', () => {
      // The call (1), the 4 items, and 2 for the 2000 characters.
      expect(stepsOf("$form.words.join('')", { words })).toBe(7);
      // The same, with 5 for the 2000 characters of the words and 3 separators of 1000 characters.
      expect(stepsOf('$form.words.join($form.separator)', { words, separator: textOf(1000) })).toBe(
        10,
      );
    });

    it('measures a separator that is not a text as the engine writes it', () => {
      // The separators are "null" and "12": 3 times 4 characters and 3 times 2 characters.
      expect(builtOf('$form.words.join(null)', { words })).toBe(2012);
      expect(builtOf('$form.words.join(12)', { words })).toBe(2006);
      expect(builtOf('$form.words.join($form.pair)', { words, pair: ['x', 'y'] })).toBe(2012);
    });

    it('stops before it writes a text over the limit', () => {
      const $form = {
        items: Array.from({ length: 1000 }, () => 'x'),
        separator: textOf(1_000_000),
      };

      expect(stoppedBy('$form.items.join($form.separator)', scopeOf($form))).toBe(
        'EXPRESSION_BUILDS_TOO_MUCH',
      );
    });
  });

  describe('steps of a spread', () => {
    const record = Object.fromEntries(Array.from({ length: 10 }, (_unused, key) => [`k${key}`, 1]));

    it('counts 1 step for each key that a spread in an object literal copies', () => {
      expect(stepsOf('({ ...$form.record })', { record })).toBe(10);
      expect(stepsOf('({ ...$form.text })', { text: textOf(5000) })).toBe(5000);
      expect(stepsOf('({ ...$form.list })', { list: [1, 2, 3] })).toBe(3);
    });

    it('counts no key for a spread of undefined, and the engine throws its TypeError', () => {
      const evaluate = compileStrict('({ ...$form.none })', { ...NO_LIMITS, maxSteps: 0 });

      expect(() => evaluate(scopeOf())).toThrow(TypeError);
    });

    it('stops a spread of a text before the engine reads the keys of the text', () => {
      // `Object.keys` of a long text builds one key for each character.
      const keys = vi.spyOn(Object, 'keys');
      const text = 'a text that is spread';

      expect(
        stoppedBy('({ ...$form.text })', scopeOf({ text }), { ...NO_LIMITS, maxSteps: 2 }),
      ).toBe('EXPRESSION_TOO_MANY_STEPS');
      expect(keys).not.toHaveBeenCalledWith(text);
    });

    it('counts the keys for each object that an arrow function builds', () => {
      const rows = [
        { a: 1, b: 2 },
        { a: 3, b: 4 },
      ];

      // The call of `map`, and for each row 2 for the arrow function of 13 units and 2 keys.
      expect(stepsOf('$form.rows.map(row => ({ ...row, total: row.a + row.b }))', { rows })).toBe(
        9,
      );
    });

    it('counts 1 step for each 1000 items that a spread in a list literal copies', () => {
      const rows = Array.from({ length: 1500 }, (_unused, id) => ({ id }));

      expect(stepsOf('[...$form.rows, ...$form.rows]', { rows })).toBe(2);
      expect(
        stepsOf('[...$form.rows, ...$form.rows, ...$form.long]', {
          rows,
          long: [...rows, ...rows],
        }),
      ).toBe(5);
      expect(stepsOf('[$form.rows, $form.rows]', { rows })).toBe(0);
    });

    it('counts the items of a spread in a list literal before the engine copies them', () => {
      const next = vi.fn(() => [4]);
      const scope = { $form: { rows: [1, 2, 3] }, $fn: { next } };

      expect(
        stoppedBy('[...$form.rows, ...$fn.next()]', scope, { ...NO_LIMITS, maxBuiltSize: 2 }),
      ).toBe('EXPRESSION_BUILDS_TOO_MUCH');
      // The first spread stops the evaluation, so the engine never reads the second one.
      expect(next).not.toHaveBeenCalled();
    });

    it('counts the written items of a list literal before the engine builds the list', () => {
      const next = vi.fn(() => 3);
      const scope = { $form: {}, $fn: { next } };

      expect(stoppedBy('[1, 2, $fn.next()]', scope, { ...NO_LIMITS, maxBuiltSize: 2 })).toBe(
        'EXPRESSION_BUILDS_TOO_MUCH',
      );
      expect(next).not.toHaveBeenCalled();
    });

    it('counts a spread of a value that is no list as the 1 item that the engine writes', () => {
      const $form = { text: 'abc', total: 1.5, bytes: new Uint8Array(5) };

      expect(builtOf('[...$form.text]', $form)).toBe(1);
      expect(builtOf('[...$form.total]', $form)).toBe(1);
      expect(builtOf('[...$form.none]', $form)).toBe(1);
      expect(builtOf('[...$form.bytes]', $form)).toBe(1);
      expect(compileStrict('[...$form.text, ...$form.none]')(scopeOf($form))).toEqual([
        'abc',
        undefined,
      ]);
    });

    it('stops a list that an expression without data copies into itself many times', () => {
      const spreads = Array.from({ length: 20 }, () => '...a').join(',');
      const grow = vi.fn((list: unknown[]) => list.length);
      const scope = { $form: {}, $fn: { grow } };
      const text = `[0,0,0,0,0,0].reduce(a=>[$fn.grow(a),${spreads}],[0])`;

      expect(stoppedBy(text, scope)).toBe('EXPRESSION_BUILDS_TOO_MUCH');
      // Each list has 1 item and 20 times the items of the list before it.
      expect(grow.mock.results.map((result) => result.value as number)).toEqual([
        1, 21, 421, 8421, 168_421, 3_368_421,
      ]);
    });
  });

  describe('built size', () => {
    const $form = { long: textOf(5000), short: textOf(3000), digits: '1'.repeat(5000), total: 1.5 };

    it('counts the characters of a text that + gives', () => {
      expect(builtOf('$form.long + $form.short', $form)).toBe(8000);
      expect(builtOf('$form.digits + 1', $form)).toBe(5001);
      expect(builtOf('1 + $form.digits', $form)).toBe(5001);
      expect(builtOf('$form.total + 1', $form)).toBe(0);
      // 1.5 + undefined gives NaN, which is no text. NaN + 'abc' builds "NaNabc".
      expect(builtOf("$form.total + $form.none + 'abc'", $form)).toBe(6);
    });

    it('counts the text of a chain of + one time', () => {
      expect(builtOf('$form.long + $form.short + $form.long', $form)).toBe(13_000);
      expect(builtOf('$form.long + ($form.short + $form.long)', $form)).toBe(13_000);
      expect(builtOf('($form.long + $form.short) + ($form.short + $form.long)', $form)).toBe(
        16_000,
      );
      expect(builtOf('`${$form.long}` + $form.short', $form)).toBe(8000);
    });

    it('counts each text again when an arrow function adds to a text', () => {
      const rows = [{ name: 'aaaa' }, { name: 'aaaa' }, { name: 'aaaa' }];

      // The three texts have 4, 8 and 12 characters.
      expect(builtOf("$form.rows.reduce((text, row) => text + row.name, '')", { rows })).toBe(24);
      // The list of 3 names, and the text of 12 characters.
      expect(builtOf("$form.rows.map(row => row.name).join('')", { rows })).toBe(15);
    });

    it('counts the characters of a template', () => {
      expect(builtOf('`${$form.long}${$form.short}`', $form)).toBe(8000);
    });

    it('counts a text that a method of a text or of a number returns', () => {
      expect(builtOf('$form.long.trim()', $form)).toBe(5000);
      expect(builtOf('$form.long.toUpperCase()', $form)).toBe(5000);
      expect(builtOf('$form.long.slice(0, 10)', $form)).toBe(10);
      expect(builtOf('$form.long.at(0)', $form)).toBe(1);
      expect(builtOf('$form.total.toFixed(2)', $form)).toBe(4);
      expect(builtOf('$form.long.includes($form.short)', $form)).toBe(0);
    });

    it('counts no size for a number or a boolean that a method returns', () => {
      // "2abc" has 4 characters.
      expect(builtOf("$form.text.indexOf('c') + $form.text", { text: 'abc' })).toBe(4);
      // "trueabc" has 7 characters.
      expect(builtOf('$form.list.includes(2) + $form.text', { list: [1, 2], text: 'abc' })).toBe(7);
    });

    it('counts the items of a list that a method of a list returns', () => {
      const rows = [{ id: 0 }, { id: 1 }, { id: 2 }, { id: 3 }, { id: 4 }];

      expect(builtOf('$form.rows.map(row => row.id)', { rows })).toBe(5);
      expect(builtOf('$form.rows.filter(row => row.id > 2)', { rows })).toBe(2);
      expect(builtOf('$form.rows.slice(1)', { rows })).toBe(4);
      expect(builtOf('$form.rows.some(row => row.id > 2)', { rows })).toBe(0);
    });

    it('does not count a text that is an item of a list', () => {
      const photos = [textOf(2_000_000)];

      expect(builtOf('$form.photos.at(0)', { photos })).toBe(0);
      expect(builtOf('$form.photos.find(photo => true)', { photos })).toBe(0);
      expect(builtOf("$form.photos.reduce((kept, photo) => photo, '')", { photos })).toBe(0);
      expect(builtOf('$form.photos[0]', { photos })).toBe(0);
      expect(builtOf("$form.photos[0] ? $form.photos[0] : ''", { photos })).toBe(0);
    });

    it('does not count a list that is an item of a list', () => {
      const lists = [Array.from({ length: 1000 }, (_unused, index) => index), [1]];

      expect(builtOf('$form.lists.at(0)', { lists })).toBe(0);
      expect(builtOf('$form.lists.find(list => true)', { lists })).toBe(0);
      expect(builtOf('$form.lists.reduce((kept, list) => kept)', { lists })).toBe(0);
    });

    it('does not count what a host function returns', () => {
      expect(builtOf('$fn.text()')).toBe(0);
      expect(builtOf('$fn.list()')).toBe(0);
    });

    it('does not count the list of a host function that has the name of a list method', () => {
      const scope = { $fn: { filter: () => [1, 2, 3] } };

      expect(stoppedBy('$fn.filter()', scope, { ...NO_LIMITS, maxBuiltSize: 0 })).toBeUndefined();
    });

    it('counts the text that join writes', () => {
      const words = Array.from({ length: 4 }, () => textOf(500));

      expect(builtOf("$form.words.join('')", { words })).toBe(2000);
      expect(builtOf('$form.sevens.join()', { sevens: [7, 7, 7] })).toBe(5);
    });

    it('counts the text of a list that an operator converts', () => {
      expect(builtOf('$form.sevens == 1', { sevens: [7, 7, 7] })).toBe(5);
    });

    it('counts the items of a list literal', () => {
      const rows = [{ id: 0 }, { id: 1 }];

      expect(builtOf('[1, 2, 3]')).toBe(3);
      expect(builtOf('[...$form.rows, 1]', { rows })).toBe(3);
      expect(builtOf('[]')).toBe(0);
    });

    it('counts the keys of an object literal', () => {
      const record = { a: 1, b: 2, c: 3 };

      expect(builtOf('({ a: 1, b: 2 })')).toBe(2);
      expect(builtOf('({ ...$form.record, extra: 1 })', { record })).toBe(4);
      expect(builtOf('({})')).toBe(0);
    });
  });

  describe('the limits of EXPRESSION_RUN_LIMITS', () => {
    it('allows 1000000 steps and 10000000 built characters, items and keys', () => {
      expect(EXPRESSION_RUN_LIMITS).toEqual({ maxSteps: 1_000_000, maxBuiltSize: 10_000_000 });
    });

    it('runs a reduce over 100000 items to the end', () => {
      const items = Array.from({ length: 100_000 }, () => 1);

      expect(
        compileStrict('$form.items.reduce((sum, item) => sum + item, 0)')(scopeOf({ items })),
      ).toBe(100_000);
    });

    it('runs a lookup of a list of codes for each of 10000 rows to the end', () => {
      const allowed = Array.from({ length: 20 }, (_unused, kind) =>
        Array.from({ length: 1000 }, (_unused2, code) => kind * 1000 + code),
      );
      const rows = Array.from({ length: 10_000 }, (_unused, id) => ({
        kind: id % 20,
        value: (id % 20) * 1000,
      }));

      expect(
        compileStrict(
          '$form.rows.filter(row => $form.allowed.at(row.kind).includes(row.value)).length',
        )(scopeOf({ rows, allowed })),
      ).toBe(10_000);
    });

    it('stops three nested loops over 200 rows', () => {
      const rows = Array.from({ length: 200 }, (_unused, id) => ({ id }));

      expect(
        stoppedBy(
          '$form.rows.map(a => $form.rows.map(b => $form.rows.map(c => a.id + b.id + c.id)))',
          scopeOf({ rows }),
        ),
      ).toBe('EXPRESSION_TOO_MANY_STEPS');
    });

    it('stops a text that doubles in each call', () => {
      const thirty = Array.from({ length: 30 }, () => 0);

      expect(
        stoppedBy("$form.thirty.reduce(text => text + text, 'aaaa')", scopeOf({ thirty })),
      ).toBe('EXPRESSION_BUILDS_TOO_MUCH');
    });

    it('stops an expression without data that searches a built text in a built text', () => {
      // Without the count of the search, V8 runs this expression for about 39 seconds.
      const text =
        "[[1,2,3,4,5,6,7,8]].map(d => [d.reduce(s => s + s, d.reduce(s => s + s, 'aaaa'))].map(s => (s + s + s + s).includes(s + 'b' + s)))";

      expect(stoppedBy(text, scopeOf())).toBe('EXPRESSION_TOO_MANY_STEPS');
    });

    it('stops a loop that compares two long texts', () => {
      const $form = { left: textOf(1_000_000), right: textOf(1_000_000) };
      const text =
        '[[1,2,3,4,5,6,7,8,9,10]].map(d => d.map(a => d.map(b => d.map(c => d.map(e => $form.left === $form.right)))))';

      expect(stoppedBy(text, scopeOf($form))).toBe('EXPRESSION_TOO_MANY_STEPS');
    });
  });

  describe('the strict policy', () => {
    it('throws ExpressionRejectedError with the issue of the step limit', () => {
      const text = '$form.rows.map(row => row)';
      let thrown: unknown;
      try {
        compileStrict(text, { ...NO_LIMITS, maxSteps: 3 })(scopeOf({ rows: [1, 2, 3] }));
      } catch (error) {
        thrown = error;
      }

      expect(thrown).toBeInstanceOf(ExpressionRejectedError);
      const rejection = thrown as ExpressionRejectedError;
      expect(rejection.code).toBe(50);
      expect(rejection.issue).toEqual({
        code: 'EXPRESSION_TOO_MANY_STEPS',
        expression: text,
        message: expect.stringContaining('more than 3 steps'),
        failsIn: 'strict-policy',
      });
      expect(rejection.message).toContain(text);
    });

    it('throws ExpressionRejectedError with the issue of the built size limit', () => {
      const text = '[1, 2, 3, 4]';
      let thrown: unknown;
      try {
        compileStrict(text, { ...NO_LIMITS, maxBuiltSize: 3 })(scopeOf());
      } catch (error) {
        thrown = error;
      }

      expect(thrown).toBeInstanceOf(ExpressionRejectedError);
      expect((thrown as ExpressionRejectedError).issue).toEqual({
        code: 'EXPRESSION_BUILDS_TOO_MUCH',
        expression: text,
        message: expect.stringContaining('more than 3 characters'),
        failsIn: 'strict-policy',
      });
    });

    it('runs an evaluation that counts exactly the limits', () => {
      const evaluate = compileStrict('$form.rows.map(row => row)', {
        maxSteps: 4,
        maxBuiltSize: 3,
      });

      expect(evaluate(scopeOf({ rows: [1, 2, 3] }))).toEqual([1, 2, 3]);
    });

    it('gives each evaluation its own count', () => {
      const evaluate = compileStrict('$form.rows.map(row => row)', { ...NO_LIMITS, maxSteps: 4 });
      const scope = scopeOf({ rows: [1, 2, 3] });

      expect(evaluate(scope)).toEqual([1, 2, 3]);
      expect(evaluate(scope)).toEqual([1, 2, 3]);
    });

    it('fails again in the evaluation after a stopped one', () => {
      const evaluate = compileStrict('$form.rows.map(row => row)', { ...NO_LIMITS, maxSteps: 3 });

      expect(() => evaluate(scopeOf({ rows: [1, 2, 3] }))).toThrow(ExpressionRejectedError);
      expect(evaluate(scopeOf({ rows: [1, 2] }))).toEqual([1, 2]);
      expect(() => evaluate(scopeOf({ rows: [1, 2, 3] }))).toThrow(ExpressionRejectedError);
    });

    it('throws the error of the limit when a host function catches it', () => {
      const swallow = (callback: () => unknown): unknown => {
        try {
          return callback();
        } catch {
          return 'caught';
        }
      };
      const evaluate = compileStrict('$fn.swallow(() => $form.rows.map(row => row))', {
        ...NO_LIMITS,
        maxSteps: 4,
      });

      expect(() => evaluate({ $form: { rows: [1, 2, 3] }, $fn: { swallow } })).toThrow(
        ExpressionRejectedError,
      );
    });

    it('throws the error of the limit when a host function throws another error after it', () => {
      const replace = (callback: () => unknown): unknown => {
        try {
          return callback();
        } catch {
          throw new RangeError('The host function failed.');
        }
      };
      const evaluate = compileStrict('$fn.replace(() => $form.rows.map(row => row))', {
        ...NO_LIMITS,
        maxSteps: 4,
      });

      expect(() => evaluate({ $form: { rows: [1, 2, 3] }, $fn: { replace } })).toThrow(
        ExpressionRejectedError,
      );
    });

    it('throws the error of the first limit when the evaluation reaches the other limit after it', () => {
      const swallow = (callback: () => unknown): unknown => {
        try {
          return callback();
        } catch {
          return 'caught';
        }
      };
      const scope = { $fn: { one: () => 1, swallow } };

      // The outer list counts its 2 items first. The third call passes the step limit. The host
      // function catches the error, and the inner list of 2 items then passes the built size
      // limit.
      expect(
        stoppedBy('[$fn.swallow(() => $fn.one()), [1, 2]]', scope, {
          maxSteps: 2,
          maxBuiltSize: 2,
        }),
      ).toBe('EXPRESSION_TOO_MANY_STEPS');
    });

    it('throws the error of the expression when no limit is reached', () => {
      expect(() => compileStrict('$form.missing.trim()')(scopeOf())).toThrow(TypeError);
    });
  });

  describe('the warn policy', () => {
    const compileWarn = (text: string, limits: ExpressionRunLimits) =>
      compileWithRunLimits(parse(normalizeArrayIndexes(text)), text, 'warn', limits);

    it('prints one warning for a compiled expression and runs to the end', () => {
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
      const text = '$form.rows.map(row => row * 2)';
      const evaluate = compileWarn(text, { ...NO_LIMITS, maxSteps: 2 });
      const scope = scopeOf({ rows: [1, 2, 3] });

      expect(evaluate(scope)).toEqual([2, 4, 6]);
      expect(evaluate(scope)).toEqual([2, 4, 6]);

      expect(warn).toHaveBeenCalledTimes(1);
      expect(warn.mock.calls[0][0]).toContain(`Expression "${text}"`);
      expect(warn.mock.calls[0][0]).toContain("fails with expressionPolicy 'strict'");
      expect(warn.mock.calls[0][0]).toContain('more than 2 steps');
    });

    it('prints one warning when an evaluation passes both limits', () => {
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
      const evaluate = compileWarn('$form.rows.map(row => [row, row])', {
        maxSteps: 1,
        maxBuiltSize: 1,
      });

      expect(evaluate(scopeOf({ rows: [1, 2, 3] }))).toEqual([
        [1, 1],
        [2, 2],
        [3, 3],
      ]);
      expect(warn).toHaveBeenCalledTimes(1);
    });

    it('prints no warning for an evaluation within the limits', () => {
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
      const evaluate = compileWarn('$form.rows.map(row => row)', { maxSteps: 4, maxBuiltSize: 3 });

      expect(evaluate(scopeOf({ rows: [1, 2, 3] }))).toEqual([1, 2, 3]);
      expect(warn).not.toHaveBeenCalled();
    });

    it.each([
      ['$form.digits * 1', { digits: '1'.repeat(5000) }],
      ['$log(1)', {}],
      ['[1, 2]', {}],
      ['({ a: 1 })', {}],
      ['`${$form.a}`', { a: 1 }],
      ['$form.long === $form.same', { long: textOf(5000), same: textOf(5000) }],
    ])('runs %s with no count after the one warning', (text, $form) => {
      vi.spyOn(console, 'warn').mockImplementation(() => undefined);
      const evaluate = compileWarn(text, { maxSteps: 0, maxBuiltSize: 0 });
      const expected = compile(parse(normalizeArrayIndexes(text)))(scopeOf($form));

      expect(evaluate(scopeOf($form))).toEqual(expected);
      // The first evaluation printed the warning, so the second one has no count.
      expect(evaluate(scopeOf($form))).toEqual(expected);
    });

    it('throws the error of a host function after the one warning', () => {
      vi.spyOn(console, 'warn').mockImplementation(() => undefined);
      const fail = () => {
        throw new RangeError('The host function failed.');
      };
      const evaluate = compileWarn('$fn.fail()', { maxSteps: 0, maxBuiltSize: 0 });

      expect(() => evaluate({ $fn: { fail } })).toThrow(RangeError);
      expect(() => evaluate({ $fn: { fail } })).toThrow(RangeError);
    });

    it('warns for the built size of a join and runs the join', () => {
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
      const evaluate = compileWarn("$form.rows.join('-')", { ...NO_LIMITS, maxBuiltSize: 4 });

      expect(evaluate(scopeOf({ rows: [1, 2, 3] }))).toBe('1-2-3');
      expect(warn).toHaveBeenCalledTimes(1);
      expect(warn.mock.calls[0][0]).toContain('more than 4 characters');
    });
  });

  describe('more than one evaluation', () => {
    it('gives an evaluation inside an evaluation its own count', () => {
      const inner = compileStrict('$form.rows.map(row => row)', { ...NO_LIMITS, maxSteps: 4 });
      const $fn = { inner: () => inner({ $form: { rows: [1, 2, 3] } }) };
      const text = '[$fn.inner(), $fn.inner()]';
      const outerOf = (maxSteps: number) => compileStrict(text, { ...NO_LIMITS, maxSteps });

      // The outer evaluation counts its 2 calls. The 4 steps of each inner one are not its steps.
      expect(outerOf(2)({ $fn })).toEqual([
        [1, 2, 3],
        [1, 2, 3],
      ]);
      // The outer count goes on after the first inner evaluation.
      expect(() => outerOf(1)({ $fn })).toThrow(ExpressionRejectedError);
    });

    it('counts an arrow function that is called after its evaluation in a run of its own', () => {
      const evaluate = compileStrict('value => [$fn.one(), $fn.one(), value]', {
        ...NO_LIMITS,
        maxSteps: 2,
      });
      const arrowFunction = evaluate(scopeOf()) as (value: number) => unknown;

      // Each call counts its 2 calls of `one` from zero.
      expect(arrowFunction(1)).toEqual([1, 1, 1]);
      expect(arrowFunction(2)).toEqual([1, 1, 2]);
    });

    it('stops an arrow function that is called after its evaluation at the limit', () => {
      const evaluate = compileStrict('() => [$fn.one(), $fn.one(), $fn.one()]', {
        ...NO_LIMITS,
        maxSteps: 2,
      });
      const arrowFunction = evaluate(scopeOf()) as () => unknown;

      expect(() => arrowFunction()).toThrow(ExpressionRejectedError);
    });

    it('counts an arrow function of another expression in the evaluation that calls it', () => {
      const stored = compileStrict('value => [$fn.one(), value]', NO_LIMITS)(scopeOf()) as (
        value: number,
      ) => unknown;
      const $form = { rows: [1, 2, 3], stored };

      // The call of `map`, the 3 items because the function is not written in the call, 2 for
      // each of the 3 calls of the stored arrow function of 8 units, and its 3 calls of `one`.
      expect(stepsOf('$form.rows.map($form.stored)', $form)).toBe(13);
    });

    describe('an arrow function of an expression with another policy', () => {
      const threeCalls = '() => [$fn.one(), $fn.one(), $fn.one()]';
      const compileWith = (text: string, policy: 'strict' | 'warn', limits: ExpressionRunLimits) =>
        compileWithRunLimits(parse(text), text, policy, limits);

      it('gives a strict function its own count while a warn evaluation runs', () => {
        const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
        const stored = compileWith(threeCalls, 'strict', { ...NO_LIMITS, maxSteps: 2 })(scopeOf());
        const evaluate = compileWith('$fn.stored()', 'warn', NO_LIMITS);

        // The warn evaluation has a count and printed no warning. The function stops at its own
        // limit, as it does when the warn expression is compiled without a count.
        expect(() => evaluate({ $fn: { stored } })).toThrow(ExpressionRejectedError);
        expect(() => evaluate({ $fn: { stored } })).toThrow(ExpressionRejectedError);
        expect(warn).not.toHaveBeenCalled();
      });

      it('does not count a warn function in the strict evaluation that calls it', () => {
        const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
        const stored = compileWith(threeCalls, 'warn', { ...NO_LIMITS, maxSteps: 2 })(scopeOf());
        const evaluate = compileWith('$fn.stored()', 'strict', { ...NO_LIMITS, maxSteps: 1 });

        // The strict evaluation counts only its call of `stored`.
        expect(evaluate({ $fn: { stored } })).toEqual([1, 1, 1]);
        // The function has a count of its own, which prints the warning of its expression.
        expect(warn).toHaveBeenCalledTimes(1);
        expect(warn.mock.calls[0][0]).toContain(`Expression "${threeCalls}"`);
      });

      it('counts a warn function in the warn evaluation that calls it', () => {
        const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
        const stored = compileWith(threeCalls, 'warn', NO_LIMITS)(scopeOf());
        const evaluate = compileWith('$fn.stored()', 'warn', { ...NO_LIMITS, maxSteps: 4 });

        expect(evaluate({ $fn: { stored } })).toEqual([1, 1, 1]);
        // The call of `stored`, 2 for the call of the function of 12 units, and its 3 calls of
        // `one` are 6 steps.
        expect(warn).toHaveBeenCalledTimes(1);
        expect(warn.mock.calls[0][0]).toContain('Expression "$fn.stored()"');
      });
    });
  });

  describe('the engine', () => {
    const parityScope = () => {
      let calls = 0;
      const symbol = Symbol('a symbol');
      const scope = {
        $form: {
          a: 6,
          b: 1.5,
          key: 'a',
          text: 'abc',
          digits: '42',
          none: undefined,
          empty: null,
          list: [1, 2, 3],
          words: ['a', 'b', 'c'],
          nested: [[1, 2], [3], null, 'x'],
          record: { a: 1, b: 2, '1,2,3': 'by list' },
          symbol,
          amount: { valueOf: () => 5, toString: () => 'five' },
          counted: {
            toString: () => {
              calls += 1;
              return 'counted';
            },
          },
        },
        $fn: {
          add: (left: number, right: number) => left + right,
          count: () => {
            calls += 1;
            return calls;
          },
          call: (callback: (value: number) => unknown) => callback(1),
          entries: (...values: unknown[]) => values,
          fail: () => {
            throw new RangeError('The host function failed.');
          },
        },
        $log: (value: unknown) => {
          calls += 1;
          return value;
        },
      };
      return { scope, callsOf: () => calls };
    };

    /** The value or the error of one compile and one evaluation, and the host calls that ran. */
    const outcomeOf = (
      text: string,
      compileText: (ast: ReturnType<typeof parse>) => (scope: unknown) => unknown,
    ) => {
      const { scope, callsOf } = parityScope();
      try {
        // `parse` is inside, because each compile gets a syntax tree of its own.
        const value = compileText(parse(normalizeArrayIndexes(text)))(scope);
        return { value, calls: callsOf() };
      } catch (error) {
        const failure = error as Error;
        // An error of the engine has a text of its own. A TypeError of V8 quotes the source code.
        const message = failure.constructor === Error ? failure.message : undefined;
        return { error: failure.constructor.name, message, calls: callsOf() };
      }
    };

    it.each([
      // Operators
      '$form.a + $form.b',
      '$form.text + $form.a',
      '$form.a + $form.text + $form.b',
      '$form.list + $form.text',
      '$form.a - $form.b',
      '$form.a * $form.b',
      '$form.a / $form.b',
      '$form.a % $form.b',
      '$form.a ** $form.b',
      '2 * null',
      '2 * undefined',
      '-$form.a',
      '+$form.digits',
      '~$form.a',
      '$form.a & 3',
      '$form.a | 3',
      '$form.a ^ 3',
      '$form.a << 2',
      '$form.a >> 1',
      '-$form.a >>> 1',
      '$form.a === $form.b',
      '$form.a !== $form.b',
      "$form.a == '6'",
      "$form.a != '6'",
      '$form.a < $form.b',
      '$form.a > $form.b',
      '$form.a <= $form.b',
      '$form.a >= $form.b',
      "$form.text < 'b'",
      "$form.list == '1,2,3'",
      '$form.list < 5',
      '$form.list * 2',
      '$form.none == null',
      '$form.empty === undefined',
      '$form.a && $form.b',
      '$form.none || $form.b',
      '$form.empty ?? $form.b',
      '!$form.a',
      'typeof $form.a',
      'void $form.a',
      "'a' in $form.record",
      '$form.list in $form.record',
      '$form.a ? 1 : 2',
      '($form.a, $form.b)',
      '$form.a; $form.b',
      '$form.a === 6;',
      '$fn.count() + $fn.count() * $fn.count()',
      '$form.symbol + 1',
      "'a' in $form.a",
      // Member reads
      '$form.list[1]',
      '$form.list.1',
      '$form.list?.[1]',
      '$form.none?.[1]',
      "$form['a']",
      '$form[$form.key]',
      '$form.record[$form.list]',
      '$form.none?.a',
      '$form.none?.a.b',
      '$form.none.a',
      '$form.none[0]',
      '$form.text[1]',
      '$form.record.__proto__',
      "$form.record['__proto__']",
      // List and object literals
      '[1, 2, ...$form.list, 3]',
      '[...$form.text]',
      '[...$form.none]',
      '[1, , 2]',
      '[]',
      '[$form.a]',
      '[...$form.list]',
      '[...$form.list, ...$form.words]',
      '[...$form.nested, ...$form.record, ...$form.a]',
      '[, 1]',
      '[($form.a, $form.b)]',
      '[$fn.count(), ...$fn.fail(), $fn.count()]',
      '({ a: 1, b: $form.a, ...$form.record })',
      '({ key: $form.key }).key',
      "({ 'a b': 1 })",
      '({ [$form.key]: 1 })',
      '({ [$form.list]: 1 })',
      '({})',
      '({ ...$form.list })',
      "({ ...'ab' })",
      '({ ...$form.none })',
      '({ ...$form.a })',
      // Templates
      '`a${$form.a}b${$form.none}c${$form.list}d${$form.empty}`',
      '`plain`',
      '`${$form.nested}`',
      '`${$form.record}`',
      '`${$form.symbol}`',
      '`${$form.amount}`',
      '`${$form.counted}${$form.counted}`',
      '`${$fn.count()}${$fn.fail()}${$fn.count()}`',
      // Methods
      '$form.list.map(x => x * 2)',
      '$form.list.map((x, index) => x + index)',
      '$form.list.map((x, index, all) => all.length)',
      '$form.list.filter(x => x > 1).length',
      '$form.list.reduce((sum, x) => sum + x, 0)',
      '$form.list.find(x => x === 2)',
      '$form.list.some(x => x > 2)',
      '$form.list.every(x => x > 2)',
      '$form.list.includes(2)',
      "$form.words.includes('b')",
      "$form.words.indexOf('b')",
      "$form.list.join('-')",
      '$form.list.join()',
      '$form.list.join(null)',
      "$form.nested.join(';')",
      '$form.list.slice(1)',
      "$form.list.slice('1')",
      '$form.list.at(-1)',
      '$form.b.toFixed(2)',
      '$form.text.toUpperCase()',
      '$form.text.toLowerCase()',
      "'  x '.trim()",
      "$form.text.includes('b')",
      "$form.text.indexOf('c')",
      '$form.text.includes($form.list)',
      '$form.text.slice(1, 2)',
      '$form.text.at(0)',
      "$form.text.padEnd(5, '-')",
      "$form.text.split('b')",
      '$form.list.map(x => $form.list.map(y => x * y))',
      '$form.list.map(x => ({ value: x }))',
      '$form.list.map(x => { value: x })',
      '$form.list.map(({ value }) => value)',
      '$form.list.map((x = 9) => x)',
      '$form.list.map((x, ...rest) => rest.length)',
      '$form.list.map((...all) => all.length)',
      '$form.list.map((...all, last) => last)',
      '$form.list.map($form.a)',
      '$form.list.map($fn.count)',
      '$form.list.map()',
      '$form.list.filter($log)',
      '$form.list.map((x => x * 2))',
      "$form.words.indexOf('c', '1')",
      "$form.text.indexOf('c', '1')",
      '$form.text.includes($form.none)',
      '$form.nested.includes($form.none)',
      // Calls
      '$fn.add(1, 2)',
      '$fn.count()',
      '$fn?.add(1, 2)',
      '$fn.add?.(1, 2)',
      '$fn.missing?.($fn.count())',
      '$fn.missing($fn.count())',
      '$fn.fail($fn.count())',
      '$fn.call(x => x + 1)',
      '$fn.entries(...$form.list)',
      '$fn.entries(1, ...$form.words)',
      '($fn.add)(1, 2)',
      '(($fn.add))(1, 2)',
      '($form.text.trim)()',
      '($form.text.trim)?.()',
      '$log($form.a)',
      '$log?.($form.a)',
      '$form.none.trim($fn.count())',
      '$form.none?.trim($fn.count())',
      '$form.none?.trim?.($fn.count())',
      '$form.text.missing?.($fn.count())',
      '$form.a.missing($fn.count())',
      '$form.empty.missing?.($fn.count())',
      '$form.text.__lookup($fn.count())',
      '$form.text.constructor($fn.count())',
      '$fn.add(1, , 2)',
      '()',
      '$form.list[]',
    ])('gives the result of the engine for %s', (text) => {
      const plain = outcomeOf(text, (ast) => compile(ast));
      const limited = outcomeOf(text, (ast) => compileWithRunLimits(ast, text, 'strict'));

      expect(limited).toEqual(plain);
    });

    it('replaces each operator of the engine that reads the content of a value', () => {
      // These operators pass a value on, or read only whether it is empty.
      const readNoContent = ['!', '&&', '||', '??', '?', ',', ';', '.', '?.', 'typeof', 'void'];
      // The engine compiles the body of an arrow function in braces with this operator.
      const compiledOnlyByTheEngine = ['{'];
      const rejectedByTheCheck = Object.keys(operators).filter(
        (name) =>
          !LIMITED_OPERATOR_NAMES.includes(name) &&
          !readNoContent.includes(name) &&
          !compiledOnlyByTheEngine.includes(name),
      );

      for (const name of rejectedByTheCheck) {
        for (const node of [
          [name, 'a'],
          [name, 'a', 'b'],
        ]) {
          const issues = checkParsedExpression('a', node);
          expect(issues.some((issue) => issue.failsIn === 'every-policy')).toBe(true);
        }
      }
      for (const name of [...READ_BINARY_OPERATORS, ...READ_UNARY_OPERATORS]) {
        expect(LIMITED_OPERATOR_NAMES.includes(name) || readNoContent.includes(name)).toBe(true);
      }
      for (const name of [
        ...LIMITED_OPERATOR_NAMES,
        ...readNoContent,
        ...compiledOnlyByTheEngine,
      ]) {
        expect(operators[name]).toBeTypeOf('function');
      }
    });

    it('leaves the operators of the engine as they were after a compile', () => {
      const before = { ...operators };

      compileStrict('$form.rows.map(row => `${row.a * 1}`) + ({ ...$form.b })');

      // `before` is a copy from after other compiles of this file. The names are older.
      expect(Object.keys(operators)).toEqual(ENGINE_OPERATOR_NAMES);
      expect(Object.keys(operators)).toEqual(Object.keys(before));
      for (const name of Object.keys(before)) {
        expect(operators[name]).toBe(before[name]);
      }
    });

    it('leaves the operators of the engine as they were after a compile that throws', () => {
      const before = { ...operators };

      expect(() => compileStrict('$fn.add(1, , 2)')).toThrow('Empty argument');

      expect(Object.keys(operators)).toEqual(ENGINE_OPERATOR_NAMES);
      expect(Object.keys(operators)).toEqual(Object.keys(before));
      for (const name of Object.keys(before)) {
        expect(operators[name]).toBe(before[name]);
      }
    });

    it('compiles a plain evaluator of the engine without the limits after a compile', () => {
      compileStrict('$form.rows.map(row => row)');
      const plain = compile(parse('$form.rows.map(row => [row, row])'));

      // The plain evaluator has no count, so it runs inside a stopped evaluation too.
      const outer = compileStrict('$fn.plain()', { maxSteps: 1, maxBuiltSize: 0 });
      const $fn = { plain: () => plain({ $form: { rows: [1, 2, 3] } }) };

      expect(outer({ $fn })).toEqual([
        [1, 1],
        [2, 2],
        [3, 3],
      ]);
    });

    it('throws at the compile when the engine has no operator that the limits replace', () => {
      const power = operators['**'];
      delete operators['**'];
      try {
        expect(() => compileStrict('$form.a + 1')).toThrow(
          'The expression engine has no operator "**"',
        );
      } finally {
        operators['**'] = power;
      }

      expect(compileStrict('$form.a ** 2')(scopeOf({ a: 3 }))).toBe(9);
    });
  });
});

describe('compileAcceptedExpression', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  /** A new instance of the module, with dev mode off. */
  const loadAgain = async () => {
    vi.resetModules();
    const devMode = await import('./dev-mode');
    const runLimits = await import('./expression-run-limits');
    return {
      enableDevMode: devMode.enableDevMode,
      compileAccepted: (text: string, policy: 'warn' | 'strict') =>
        runLimits.compileAcceptedExpression(parse(normalizeArrayIndexes(text)), text, policy),
    };
  };

  // Two texts of 6000000 characters: the sum is over the limit of the built size.
  const overTheBuiltSize = '$form.half + $form.half';
  const scope = { $form: { half: textOf(6_000_000) } };

  it('stops an evaluation over a limit with the strict policy', async () => {
    const { compileAccepted } = await loadAgain();

    expect(() => compileAccepted(overTheBuiltSize, 'strict')(scope)).toThrow(
      '[EXPRESSION_BUILDS_TOO_MUCH]',
    );
  });

  it('prints one warning with the warn policy in dev mode', async () => {
    const { compileAccepted, enableDevMode } = await loadAgain();
    enableDevMode();
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const evaluate = compileAccepted(overTheBuiltSize, 'warn');

    expect(evaluate(scope)).toHaveLength(12_000_000);
    expect(evaluate(scope)).toHaveLength(12_000_000);
    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn.mock.calls[0][0]).toContain('more than 10000000 characters');
  });

  it('compiles no limit with the warn policy outside dev mode', async () => {
    const { compileAccepted, enableDevMode } = await loadAgain();
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const evaluate = compileAccepted(overTheBuiltSize, 'warn');
    // Dev mode that starts after the compile does not change the compiled expression.
    enableDevMode();

    expect(evaluate(scope)).toHaveLength(12_000_000);
    expect(warn).not.toHaveBeenCalled();
  });
});
