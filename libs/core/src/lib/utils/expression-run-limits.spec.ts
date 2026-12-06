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
  compileAsTextWithRunLimits,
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
      'counts 1 step for each 500 characters when %s compares two texts of one length',
      (operator) => {
        expect(stepsOf(`$form.long ${operator} $form.same`, $form)).toBe(10);
        // Two texts of different lengths are not equal, and no character is read.
        expect(stepsOf(`$form.long ${operator} $form.short`, $form)).toBe(0);
      },
    );

    it.each(['<', '>', '<=', '>='])(
      'counts 1 step for each 500 characters of the shorter text when %s compares two texts',
      (operator) => {
        expect(stepsOf(`$form.long ${operator} $form.same`, $form)).toBe(10);
        expect(stepsOf(`$form.long ${operator} $form.short`, $form)).toBe(6);
      },
    );

    describe('texts that are shorter than one step', () => {
      const half = '1'.repeat(50);

      it('adds up the characters of the texts that one evaluation converts to numbers', () => {
        // The first `-` converts two texts, and each other `-` converts one: 200 characters (2),
        // and 1 step for each of the 4 texts of 20 or more characters.
        expect(stepsOf('$form.half - $form.half - $form.half - $form.half', { half })).toBe(6);
        // 150 characters are 1 step. The other 50 characters stay in the count.
        expect(stepsOf('$form.half - $form.half - $form.half', { half })).toBe(4);
        expect(stepsOf('$form.half - 0', { half })).toBe(1);
      });

      it('counts 199 steps for 100 conversions of a text of 99 characters', () => {
        const rows = Array.from({ length: 100 }, () => '1'.repeat(99));

        // The call of `map` (1), 100 calls of the function of 4 units (100), 9900 characters (99),
        // and 100 texts of 20 or more characters (100).
        expect(stepsOf('$form.rows.map(text => text - 0)', { rows })).toBe(300);
      });

      it.each(['<', '>', '<=', '>=', '===', '!==', '==', '!='])(
        'adds up the characters of the texts that %s compares in one evaluation',
        (operator) => {
          const texts = { left: textOf(250), right: textOf(250) };
          const comparison = `$form.left ${operator} $form.right`;

          // Each comparison reads 250 characters, which is half a step.
          expect(stepsOf(comparison, texts)).toBe(0);
          expect(stepsOf(`[${comparison}, ${comparison}]`, texts)).toBe(1);
          expect(stepsOf(`[${comparison}, ${comparison}, ${comparison}]`, texts)).toBe(1);
          expect(
            stepsOf(`[${comparison}, ${comparison}, ${comparison}, ${comparison}]`, texts),
          ).toBe(2);
        },
      );

      it('counts 500 steps for two texts of 250000 characters that an operator compares', () => {
        const texts = { left: textOf(250_000), right: textOf(250_000) };

        expect(stepsOf('$form.left === $form.right', texts)).toBe(500);
        expect(stepsOf('$form.left < $form.right', texts)).toBe(500);
      });

      it('adds up a conversion and a comparison in one count', () => {
        const texts = { half, left: textOf(250), right: textOf(250) };

        // 50 converted characters and 250 compared characters are half a step each. The text of
        // 50 characters counts 1 step more.
        expect(stepsOf('[$form.half - 0, $form.left < $form.right]', texts)).toBe(2);
      });

      it('counts a short text that the expression writes under a unary operator', () => {
        // Each text of 50 characters counts half a step, and 1 step more for its length.
        expect(stepsOf(`[+'${half}', -'${half}']`)).toBe(3);
        expect(stepsOf(`[~'${half}', ~'${half}', ~'${half}', ~'${half}']`)).toBe(6);
        // A number that the expression writes is no text.
        expect(stepsOf('[-5, +5, ~5]')).toBe(0);
      });

      it('counts a text of one character that the expression writes under a unary operator', () => {
        const rows = Array.from({ length: 100 }, () => 0);

        // The call of `map` (1), 100 calls of the function of 3 units (100), and 100 characters
        // (1).
        expect(stepsOf("$form.rows.map(row => +'1')", { rows })).toBe(102);
      });

      it('counts two loops that convert a text of 99 characters 32 times in each call', () => {
        const rows = Array.from({ length: 40 }, () => '1'.repeat(99));
        const eight = '(t-t-t-t-t-t-t-t)';
        const text = `$form.rows.map(a => $form.rows.map(t => ${eight}-${eight}-${eight}-${eight})).length`;

        // Each of the 1600 inner calls counts 9 steps for its 64 units, 31.68 steps for the 3168
        // characters of its 32 conversions, and 32 steps for 32 texts of 20 or more characters
        // (116,288). The outer loop counts 121.
        expect(stepsOf(text, { rows })).toBe(116_409);
      });

      it('adds up the places and the characters of the text searches of one evaluation', () => {
        const texts = { text: textOf(9), searched: 'b'.repeat(5) };
        const search = '$form.text.includes($form.searched)';

        // The searched text fits at 5 places. Each search counts its call, 5 places / 25 and 5
        // places x 5 characters / 500, which is a quarter of a step.
        expect(stepsOf(search, texts)).toBe(1);
        expect(stepsOf(`[${search}, ${search}, ${search}]`, texts)).toBe(3);
        expect(stepsOf(`[${search}, ${search}, ${search}, ${search}]`, texts)).toBe(5);
        expect(stepsOf(`[${Array.from({ length: 8 }, () => search).join(', ')}]`, texts)).toBe(10);
      });

      it('adds up the characters of the searches for one character in a text', () => {
        const text = textOf(250);
        const search = "$form.text.includes('b')";

        // Each search counts its call, 250 places / 25 and 250 places x 1 character / 500, which
        // is 10.5 steps.
        expect(stepsOf(search, { text })).toBe(11);
        expect(stepsOf(`[${search}, ${search}]`, { text })).toBe(23);
        expect(stepsOf(`[${search}, ${search}, ${search}]`, { text })).toBe(34);
      });

      it('adds up a conversion and a text search in one count', () => {
        const texts = { half, text: textOf(250) };

        // The text of 50 characters counts half a step for its characters, and 1 step for its
        // length. The search counts its call (1), 250 places / 25 (10), and 250 places x 1
        // character / 500 (half a step).
        expect(stepsOf("[$form.half - 0, $form.text.includes('b')]", texts)).toBe(13);
      });

      it('counts two loops that search a text of 127 characters 16 times in each call', () => {
        const rowsOf = (text: string) => Array.from({ length: 40 }, () => text);
        const searches = Array.from({ length: 16 }, () => 't.includes(s)').join(', ');
        const text = `$form.texts.map(t => $form.searched.map(s => [${searches}])).length`;
        const texts = rowsOf(textOf(127));
        // JavaScript does not search for a text that is longer than the text.
        const withNoSearch = stepsOf(text, { texts, searched: rowsOf('b'.repeat(128)) });

        // A searched text of 124 characters fits at 4 places. Each of the 25600 searches counts 4
        // places / 25 and 4 places x 124 characters / 500, which is 1.152 steps.
        expect(stepsOf(text, { texts, searched: rowsOf('b'.repeat(124)) })).toBe(
          withNoSearch + 29_491,
        );
      });
    });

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
      // 50 for the characters, and 1 for a text of 20 or more characters.
      expect(stepsOf(text, { digits: '1'.repeat(5000) })).toBe(51);
    });

    it.each(['<', '>', '<=', '>=', '==', '!='])(
      'counts 1 step for each 100 characters of a text that %s compares with a number',
      (operator) => {
        // 50 for the characters, and 1 for a text of 20 or more characters.
        expect(stepsOf(`$form.digits ${operator} 5`, { digits: '1'.repeat(5000) })).toBe(51);
        expect(stepsOf(`5 ${operator} $form.digits`, { digits: '1'.repeat(5000) })).toBe(51);
      },
    );

    it('counts a text that == compares with a list as a text that is compared', () => {
      // The list becomes the text "7,7" (2 steps). Two texts of different lengths are not equal,
      // and no character is read.
      expect(stepsOf('$form.long == $form.pair', { ...$form, pair: [7, 7] })).toBe(2);
      // The list becomes a text of 5000 characters (1 step for the item, 5 for the text).
      // JavaScript then compares two texts of the same length (10 steps).
      expect(stepsOf('$form.long == $form.wrapped', { ...$form, wrapped: [textOf(5000)] })).toBe(
        16,
      );
    });

    it('counts no step when == compares a text with null or undefined', () => {
      expect(stepsOf('$form.empty == $form.long', { ...$form, empty: null })).toBe(0);
      expect(stepsOf('$form.none == $form.long', $form)).toBe(0);
    });

    it('counts a text that == compares with a function as a text that is compared', () => {
      // The function becomes the text of its source (1 step), which is shorter than the text.
      // Two texts of different lengths are not equal, and no character is read.
      expect(stepsOf('$fn.one == $form.long', $form)).toBe(1);
    });

    it('counts a long text that the expression writes and converts to a number', () => {
      // The characters, and 1 step for a text of 20 or more characters.
      expect(stepsOf(`'${'1'.repeat(250)}' * 1`)).toBe(3);
      expect(stepsOf(`'${'1'.repeat(99)}' * 1`)).toBe(1);
    });

    it('counts 1 step more for a text of 20 or more characters that is converted to a number', () => {
      // 19 characters are 0.19 step. 20 characters are 0.2 step and 1 more.
      expect(stepsOf('$form.digits - 0', { digits: '1'.repeat(19) })).toBe(0);
      expect(stepsOf('$form.digits - 0', { digits: '1'.repeat(20) })).toBe(1);
      // V8 compares big numbers to convert this text of 20 digits. 4 conversions of its 26
      // characters count 1.04 steps, and 4 more.
      const hard = '1.0000000000000001079e-300';
      const four = '[$form.hard - 0, $form.hard - 0, $form.hard - 0, $form.hard - 0]';
      expect(stepsOf(four, { hard })).toBe(5);
    });

    it('counts 1 step for each 1000 characters of a text that is a property key', () => {
      const record = { a: 1 };

      expect(stepsOf('$form.record[$form.long]', { ...$form, record })).toBe(5);
      expect(stepsOf('$form.record?.[$form.long]', { ...$form, record })).toBe(5);
      expect(stepsOf('$form.long in $form.record', { ...$form, record })).toBe(5);
      // The engine converts a list of 1 item that holds the computed key: 1 more step.
      expect(stepsOf('({ [$form.long]: 1 })', $form)).toBe(6);
    });

    it('counts a text of 1000 characters that the expression writes as a property key or as a part of a template', () => {
      const record = { a: 1 };

      expect(stepsOf(`$form.record['${textOf(1000)}']`, { record })).toBe(1);
      expect(stepsOf(`$form.record['${textOf(999)}']`, { record })).toBe(0);
      // The part (1), and the text that the template builds (1).
      expect(stepsOf(`\`\${'${textOf(1000)}'}\``)).toBe(2);
      expect(stepsOf(`\`\${'${textOf(999)}'}\``)).toBe(0);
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

      // The call (1) and the argument: 50 for its characters, and 1 for a text of 20 or more
      // characters.
      expect(stepsOf("'abc'.slice($form.digits)", { digits })).toBe(52);
      expect(stepsOf("'abc'.at($form.digits)", { digits })).toBe(52);
      // The text "1.50" that `toFixed` writes for 1.5 counts 2 more.
      expect(stepsOf('$form.total.toFixed($form.digits)', { digits, total: 1.5 })).toBe(54);
      expect(stepsOf('$form.three.at($form.digits)', { digits, three: [1, 2, 3] })).toBe(52);
      expect(stepsOf('$form.three.slice(0, $form.digits)', { digits, three: [1, 2, 3] })).toBe(52);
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

    it('measures only the items that a list holds when the measure reads its length', () => {
      // Each item is a getter that adds one more such item when it is read, up to 50 items.
      const growing = (): unknown[] => {
        const list: unknown[] = [];
        const add = (): void => {
          Object.defineProperty(list, list.length, {
            get: () => {
              if (list.length < 50) {
                add();
              }
              return 'x';
            },
            configurable: true,
            enumerable: true,
          });
        };
        add();
        return list;
      };
      const isStoppedAt = (maxBuiltSize: number): boolean =>
        stoppedBy("$form.list.join('-')", scopeOf({ list: growing() }), {
          ...NO_LIMITS,
          maxBuiltSize,
        }) !== undefined;

      // JavaScript reads the length one time. The text of the one item that the list holds then.
      expect(lowestLimit(isStoppedAt)).toBe(1);
    });

    it('counts the numbers of a typed array', () => {
      expect(stepsOf("$form.bytes == 'x'", { bytes: new Uint8Array(10) })).toBe(10);
    });

    it('throws the error of an item whose conversion throws, and counts no text for the list', () => {
      const throwing = {
        toString: () => {
          throw new RangeError('This item has no text.');
        },
      };

      // The measure throws the error of the item, as the conversion of JavaScript does.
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

    it('throws the error of the first conversion of an item, as JavaScript does', () => {
      let conversions = 0;
      const failsOnce = {
        toString: () => {
          conversions += 1;
          if (conversions === 1) {
            throw new RangeError('The first conversion fails.');
          }
          return 'x';
        },
      };

      expect(() => compileStrict("$form.items + ''")(scopeOf({ items: [failsOnce] }))).toThrow(
        RangeError,
      );
      expect(conversions).toBe(1);
    });

    it('converts no item after an item whose conversion throws the error of another evaluation', () => {
      const inner = compileStrict('$form.rows.map(row => row)', { ...NO_LIMITS, maxSteps: 2 });
      let innerEvaluations = 0;
      const stopped = {
        toString: () => {
          innerEvaluations += 1;
          return inner({ $form: { rows: [1, 2, 3] } });
        },
      };

      expect(() =>
        compileStrict("$form.items + ''")(scopeOf({ items: [stopped, stopped, stopped] })),
      ).toThrow(ExpressionRejectedError);
      // JavaScript converts the first item only.
      expect(innerEvaluations).toBe(1);
    });

    it('throws the error of the limit when the conversion of an item replaces it with another error', () => {
      const seen: string[] = [];
      const $fn = {
        item: (callback: () => unknown) => ({
          toString: () => {
            try {
              return String(callback());
            } catch {
              throw new Error('Another error.');
            }
          },
        }),
        caught: (callback: () => unknown) => {
          try {
            return callback();
          } catch (error) {
            seen.push(error instanceof ExpressionRejectedError ? 'limit' : 'other');
            throw error;
          }
        },
      };
      const evaluate = compileStrict(
        "$fn.caught(() => [$fn.item(() => $form.rows.map(row => row))] + '')",
        { ...NO_LIMITS, maxSteps: 50 },
      );
      const rows = Array.from({ length: 100 }, () => 1);

      expect(() => evaluate({ $form: { rows }, $fn })).toThrow(ExpressionRejectedError);
      // The measure of the item reaches the limit. A host function around it sees that error.
      expect(seen).toEqual(['limit']);
    });

    it('measures a list as an empty text in another evaluation inside the conversion of its item', () => {
      const text = "$form.list + ''";
      const resultOf = (evaluate: (scope: unknown) => unknown): unknown => {
        let conversions = 0;
        const list: unknown[] = [];
        const scope = scopeOf({ list });
        list.push({
          toString: () => {
            conversions += 1;
            if (conversions > 20) {
              throw new RangeError('The conversion repeats.');
            }
            return `<${String(evaluate(scope))}>`;
          },
        });
        return evaluate(scope);
      };

      // JavaScript writes a list as an empty text inside its own conversion, also when another
      // evaluation converts it.
      expect(resultOf(compile(parse(text)))).toBe('<>');
      expect(resultOf(compileStrict(text))).toBe('<>');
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

  describe('steps of a number that is written as a text', () => {
    it('counts 1 step for each 2 characters of a number that is not a safe integer in a template', () => {
      // "19.99" has 5 characters: 2.5 steps. The half step stays in the count.
      expect(stepsOf('`${$form.price}`', { price: 19.99 })).toBe(2);
      expect(stepsOf('[`${$form.price}`, `${$form.price}`]', { price: 19.99 })).toBe(5);
      // A safe integer counts nothing.
      expect(stepsOf('`${$form.price}`', { price: 1999 })).toBe(0);
      expect(stepsOf('`${$form.price}`', { price: Number.MAX_SAFE_INTEGER })).toBe(0);
      // A number that is not a safe integer can have no decimals: "9007199254740992" (8).
      expect(stepsOf('`${$form.price}`', { price: 2 ** 53 })).toBe(8);
    });

    it('counts the text of a number that is not a safe integer as an operand of +', () => {
      // "0.5" has 3 characters.
      expect(stepsOf("'x' + $form.half", { half: 0.5 })).toBe(1);
      expect(stepsOf("['x' + $form.half, $form.half + 'x']", { half: 0.5 })).toBe(3);
      // Two numbers give a number, and no text is written.
      expect(stepsOf('$form.half + $form.half', { half: 0.5 })).toBe(0);
      expect(stepsOf("'x' + $form.whole", { whole: 12 })).toBe(0);
    });

    it('counts the text of a number item two times in a list that is converted', () => {
      const halves = Array.from({ length: 1000 }, () => 0.5);
      const sevens = Array.from({ length: 1000 }, () => 7);

      // The call (1), the read of the list (1), the 1000 items, 1000 x 3 characters for the
      // measure and 1000 x 3 for JavaScript (3000), and the 3999 characters of the text (3).
      expect(stepsOf('$form.halves.join()', { halves })).toBe(4005);
      expect(stepsOf("$form.halves == 'x'", { halves })).toBe(4003);
      // Whole numbers count as before.
      expect(stepsOf('$form.sevens.join()', { sevens })).toBe(1003);
    });

    it('counts the text of a number key that is not a safe integer one time', () => {
      const record = { '0.5': 'half' };

      expect(compileStrict('$form.record[$form.half]')(scopeOf({ record, half: 0.5 }))).toBe(
        'half',
      );
      expect(compileStrict('$form.half in $form.record')(scopeOf({ record, half: 0.5 }))).toBe(
        true,
      );
      // "0.5" has 3 characters: 1.5 steps.
      expect(stepsOf('$form.record[$form.half]', { record, half: 0.5 })).toBe(1);
      expect(stepsOf('$form.record?.[$form.half]', { record, half: 0.5 })).toBe(1);
      expect(stepsOf('$form.half in $form.record', { record, half: 0.5 })).toBe(1);
      expect(
        stepsOf('[$form.record[$form.half], $form.record[$form.half]]', { record, half: 0.5 }),
      ).toBe(3);
      // An index is a safe integer, and it counts nothing.
      expect(stepsOf('$form.list[$form.index]', { list: [1, 2], index: 1 })).toBe(0);
    });

    it('counts the text of a number that a text search searches for', () => {
      // The call (1), "0.5" (1.5), and the search at 2 places (0.092).
      expect(stepsOf('$form.text.includes($form.half)', { text: 'a0.5', half: 0.5 })).toBe(2);
    });

    it('counts the text of a number separator of join one time', () => {
      const words = ['a', 'b'];

      expect(compileStrict('$form.words.join($form.half)')(scopeOf({ words, half: 0.5 }))).toBe(
        'a0.5b',
      );
      // The call (1), "0.5" (1.5), and the 2 items (2).
      expect(stepsOf('$form.words.join($form.half)', { words, half: 0.5 })).toBe(4);
    });

    it('counts the text of a number separator of the join of a host one time', () => {
      const own = Object.assign(['a', 'b'], { join: () => 0 });

      // The call (1), "0.5" (1.5), and the 2 items (2).
      expect(stepsOf('$form.own.join($form.half)', { own, half: 0.5 })).toBe(4);
      expect(stepsOf('$form.own.join($form.whole)', { own, whole: 5 })).toBe(3);
    });

    it('counts the text that toFixed gives for a number that is not a safe integer', () => {
      // The call (1), and "19.99" (2.5).
      expect(stepsOf('$form.price.toFixed(2)', { price: 19.987 })).toBe(3);
      // "1.2345e+300" has 11 characters: the call (1), and 5.5.
      expect(stepsOf('$form.price.toFixed(2)', { price: 1.2345e300 })).toBe(6);
      // The call (1). A safe integer counts nothing more.
      expect(stepsOf('$form.price.toFixed(2)', { price: 19 })).toBe(1);
    });

    it('counts no text for a BigInt value', () => {
      const big = BigInt('123456789012345678901234567890');

      expect(stepsOf('`${$form.big}`', { big })).toBe(0);
    });

    it('counts no text for a method of a number that gives no text', () => {
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
      // Only the warn policy runs a method outside the allowed list.
      const text = '$form.half.valueOf()';
      const evaluate = compileWithRunLimits(parse(text), text, 'warn', NO_LIMITS);

      expect(evaluate(scopeOf({ half: 0.5 }))).toBe(0.5);
      expect(warn).not.toHaveBeenCalled();
    });
  });

  describe('steps of an object that is converted and is no list', () => {
    const $form = {
      digits: `${'0'.repeat(4999)}2`,
      long: textOf(5000),
      same: textOf(5000),
      record: { a: 1 },
      three: [1, 2, 3],
      total: 1.5,
    };

    it.each([
      '+{ valueOf: () => $form.digits }',
      '-{ valueOf: () => $form.digits }',
      '~{ valueOf: () => $form.digits }',
      '({ valueOf: () => $form.digits }) * 1',
      '1 * ({ valueOf: () => $form.digits })',
      '({ valueOf: () => $form.digits }) - 1',
      '({ valueOf: () => $form.digits }) / 1',
      '({ valueOf: () => $form.digits }) % 7',
      '({ valueOf: () => $form.digits }) ** 1',
      '({ valueOf: () => $form.digits }) | 0',
      '({ valueOf: () => $form.digits }) & 1',
      '({ valueOf: () => $form.digits }) ^ 1',
      '({ valueOf: () => $form.digits }) << 1',
      '({ valueOf: () => $form.digits }) >> 1',
      '({ valueOf: () => $form.digits }) >>> 1',
      '({ valueOf: () => $form.digits }) < 5',
      '5 >= ({ valueOf: () => $form.digits })',
      '({ valueOf: () => $form.digits }) == 5',
      '5 != ({ valueOf: () => $form.digits })',
    ])('counts the text that the function of the object returns as a number in %s', (text) => {
      // The object (1), the call of its function (1), and the 5000 digits (51).
      expect(stepsOf(text, $form)).toBe(53);
    });

    it('counts the text that the function of the object returns as a text that is compared', () => {
      // The object (1), the call of its function (1), and the 5000 characters (10). JavaScript
      // compares two texts, and converts neither to a number.
      expect(stepsOf('({ toString: () => $form.long }) < $form.same', $form)).toBe(12);
      expect(stepsOf('({ toString: () => $form.long }) == $form.same', $form)).toBe(12);
      // Two texts of different lengths are not equal, and no character is read.
      expect(stepsOf("({ toString: () => $form.long }) == 'x'", $form)).toBe(2);
      expect(stepsOf("({ toString: () => 'x' }) == $form.same", $form)).toBe(2);
    });

    it('counts the text that the function of the object returns as a property key', () => {
      // The object (1), the call of its function (1), and the 5000 characters of the key (5).
      expect(stepsOf('$form.record[{ toString: () => $form.long }]', $form)).toBe(7);
      expect(stepsOf('$form.record?.[{ toString: () => $form.long }]', $form)).toBe(7);
      expect(stepsOf('({ toString: () => $form.long }) in $form.record', $form)).toBe(7);
    });

    it('counts the text that the function of the object returns as the searched text of a text', () => {
      const texts = { text: textOf(100_000), searched: 'b'.repeat(20) };

      // The call (1), the text (100), the object (1), the call of its function (1), and the
      // search for 20 characters (7998).
      expect(stepsOf('$form.text.includes({ toString: () => $form.searched })', texts)).toBe(8101);
      expect(stepsOf('$form.text.indexOf({ toString: () => $form.searched })', texts)).toBe(8101);
    });

    it.each([
      "'abc'.slice({ valueOf: () => $form.digits })",
      "'abc'.slice(0, { valueOf: () => $form.digits })",
      "'abc'.at({ valueOf: () => $form.digits })",
      "'abc'.indexOf('b', { valueOf: () => $form.digits })",
      "'abc'.includes('b', { valueOf: () => $form.digits })",
      '$form.three.at({ valueOf: () => $form.digits })',
      '$form.three.slice({ valueOf: () => $form.digits })',
      '$form.three.slice(0, { valueOf: () => $form.digits })',
      '$form.three.includes(1, { valueOf: () => $form.digits })',
      '$form.three.indexOf(1, { valueOf: () => $form.digits })',
      // A search in a list of one item reads its start index.
      '[5].includes(5, { valueOf: () => $form.digits })',
    ])('counts the text that the function of the object returns as a number in %s', (text) => {
      // The call (1), the object (1), the call of its function (1), and the 5000 digits (51).
      expect(stepsOf(text, $form)).toBe(54);
    });

    it('counts the text that the function of the object returns as the digits of toFixed', () => {
      // The call (1), the object (1), the call of its function (1), the 5000 digits (51), and the
      // text "1.50" that `toFixed` writes for 1.5 (2).
      expect(stepsOf('$form.total.toFixed({ valueOf: () => $form.digits })', $form)).toBe(56);
    });

    it('counts the object and no text when a method does not convert the argument', () => {
      // The call (1) and the object (1). `slice` reads 2 arguments, and `trim` reads none.
      expect(stepsOf("'abc'.slice(0, 1, { valueOf: () => $form.digits })", $form)).toBe(2);
      expect(stepsOf("'abc'.trim({ valueOf: () => $form.digits })", $form)).toBe(2);
      // The call (1). A search in a list without items does not convert its start index, and
      // the object counts nothing.
      expect(stepsOf('[].includes(1, { valueOf: () => $form.digits })', $form)).toBe(1);
    });

    it('counts a text that a method does not read as a text that is converted to a number', () => {
      // The call (1) and the 5000 digits (51). The limit code does not know that the method
      // reads no third argument.
      expect(stepsOf("'abc'.slice(0, 1, $form.digits)", $form)).toBe(52);
      expect(stepsOf("'abc'.includes('b', 0, $form.digits)", $form)).toBe(52);
      expect(stepsOf('$form.three.includes(1, 0, $form.digits)', $form)).toBe(52);
    });

    it('counts a text start index of a search in a list only when the list has items', () => {
      // The call (1) and the 5000 digits (51).
      expect(stepsOf('$form.three.includes(1, $form.digits)', $form)).toBe(52);
      // The call (1). JavaScript converts no start index for a list without items.
      expect(stepsOf('[].includes(1, $form.digits)', $form)).toBe(1);
    });

    it('reads RegExp.prototype as no regular expression when it has no Symbol.match', () => {
      const prototype = RegExp.prototype as unknown as Record<symbol, unknown>;
      const match = Object.getOwnPropertyDescriptor(prototype, Symbol.match);
      const text = "'a/(?:)/b'.includes($form.pattern)";
      const scope = scopeOf({ pattern: RegExp.prototype });
      Reflect.deleteProperty(prototype, Symbol.match);
      try {
        // `includes` searches for the text of the object, "/(?:)/".
        expect(compile(parse(text))(scope)).toBe(true);
        expect(compileStrict(text)(scope)).toBe(true);
      } finally {
        Object.defineProperty(prototype, Symbol.match, match as PropertyDescriptor);
      }
    });

    it('counts a list that is compared with a number as a list that is converted, one time', () => {
      const numbers = Array.from({ length: 200 }, () => 7);

      // The 200 items. The text of the list has 399 characters, and it counts as built.
      expect(stepsOf('$form.numbers == 5', { numbers })).toBe(200);
      expect(stepsOf('$form.numbers < 5', { numbers })).toBe(200);
    });

    it('counts a searched value with Symbol.match as includes of a text reads it', () => {
      const values = {
        // `includes` reads a regular expression with a false `Symbol.match` as any other object.
        searched: Object.assign(/b/, { [Symbol.match]: false }),
      };

      // The call (1) and the object (1).
      expect(stepsOf("'a/b/c'.includes($form.searched)", values)).toBe(2);
      expect(compileStrict("'a/b/c'.includes($form.searched)")(scopeOf(values))).toBe(true);
    });

    it('stops at a limit that the function of the object reaches', () => {
      // The object (1), 2 for the call of its function of 13 units, the call of `map` (1), and
      // the 3 calls of the inner function.
      const text = '+{ valueOf: () => $form.three.map(item => item).length }';

      expect(stepsOf(text, $form)).toBe(7);
      expect(stoppedBy(text, scopeOf($form), { ...NO_LIMITS, maxSteps: 6 })).toBe(
        'EXPRESSION_TOO_MANY_STEPS',
      );
    });

    it('throws a TypeError for an object whose functions return no value that can be converted', () => {
      const evaluate = compileStrict(
        '+{ valueOf: () => $form.three, toString: () => $form.record }',
      );

      expect(() => evaluate(scopeOf($form))).toThrow(TypeError);
    });

    it('throws a TypeError for an object whose Symbol.toPrimitive is no function', () => {
      const evaluate = () =>
        compileStrict('+$form.wrong')(scopeOf({ wrong: { [Symbol.toPrimitive]: 1 } }));

      expect(evaluate).toThrow(TypeError);
      expect(evaluate).toThrow('Symbol.toPrimitive is not a function');
    });

    it('converts a Date and an object with Symbol.toPrimitive as JavaScript does', () => {
      const hints: string[] = [];
      const values = {
        start: new Date(2026, 0, 1),
        end: new Date(2026, 0, 2),
        record: { 'by text': 1 },
        exotic: {
          [Symbol.toPrimitive]: (hint: string) => {
            hints.push(hint);
            return hint === 'number' ? 21 : 'by text';
          },
        },
      };
      const valueOf = (text: string) => compileStrict(text)(scopeOf(values));

      expect(valueOf('$form.end - $form.start')).toBe(86_400_000);
      expect(valueOf('$form.start < $form.end')).toBe(true);
      expect(valueOf('$form.exotic * 2')).toBe(42);
      expect(valueOf('$form.exotic > 20')).toBe(true);
      expect(valueOf("$form.exotic == 'by text'")).toBe(true);
      expect(valueOf('$form.record[$form.exotic]')).toBe(1);
      expect(valueOf("'it is by text'.includes($form.exotic)")).toBe(true);
      expect(hints).toEqual(['number', 'number', 'default', 'string', 'string']);

      // The object as the right operand.
      hints.length = 0;
      expect(valueOf('20 < $form.exotic')).toBe(true);
      expect(valueOf("'by text' == $form.exotic")).toBe(true);
      expect(hints).toEqual(['number', 'default']);
    });

    it('gives a method that a host wrote for its own list the arguments as they are', () => {
      const options = { from: 1 };
      const own = Object.assign([1, 2, 3], {
        slice: (argument: unknown) => argument,
        join: (argument: unknown) => argument,
        includes: (_searched: unknown, argument: unknown) => argument,
      });
      const ownBytes = Object.assign(new Uint8Array(2), {
        map: (callback: () => unknown) => callback(),
      });
      const scope = scopeOf({ own, ownBytes, options });

      expect(compileStrict('$form.own.slice($form.options)')(scope)).toBe(options);
      expect(compileStrict('$form.own.join($form.options)')(scope)).toBe(options);
      expect(compileStrict('$form.own.includes(1, $form.options)')(scope)).toBe(options);
      expect(compileStrict('$form.ownBytes.map(() => $form.options)')(scope)).toBe(options);
    });

    it('counts each argument of a method that a host wrote for its own list as a value that it can convert', () => {
      const own = Object.assign([1, 2, 3], {
        slice: () => 0,
        join: () => 0,
        includes: () => false,
      });
      const values = { own, digits: $form.digits, three: [1, 2, 3], record: { a: 1 } };

      // The call (1) and the 5000 digits (51): the text counts as a number.
      expect(stepsOf('$form.own.slice($form.digits)', values)).toBe(52);
      // The call (1), the 3 items of the separator, and the 3 items of the list.
      expect(stepsOf('$form.own.join($form.three)', values)).toBe(7);
      // The text of the separator (5 characters), and the 3 items with 2 separators (13).
      expect(builtOf('$form.own.join($form.three)', values)).toBe(18);
      // The call (1) and the 3 items of the list. The separator has 1 character.
      expect(stepsOf('$form.own.join(5)', values)).toBe(4);
      expect(builtOf('$form.own.join(5)', values)).toBe(5);
      // The call (1), the object (1), and the 3 items of the list. The text of the object is not
      // known without its conversion, so the separator has no characters.
      expect(stepsOf('$form.own.join($form.record)', values)).toBe(5);
      expect(builtOf('$form.own.join($form.record)', values)).toBe(3);
      // The call (1) and the 3 items of the list argument, whose text has 5 characters.
      expect(stepsOf('$form.own.slice($form.three)', values)).toBe(4);
      expect(builtOf('$form.own.slice($form.three)', values)).toBe(5);
      // The call (1). Numbers that stay count nothing.
      expect(stepsOf('$form.own.slice(5, 6)', values)).toBe(1);
      // The call (1) and the 5000 digits (51).
      expect(stepsOf('$form.own.includes(1, $form.digits)', values)).toBe(52);
    });
  });

  describe('steps of map of a typed array', () => {
    const digits = `${'0'.repeat(4999)}2`;
    const bytes = () => new Uint8Array(3);

    it('counts each text that the function returns as a text that is converted to a number', () => {
      // The call of `map` (1), and for each of the 3 bytes the call of the function (1) and the
      // 5000 digits (51).
      expect(stepsOf('$form.bytes.map(b => $form.digits)', { bytes: bytes(), digits })).toBe(157);
      // `map` of a list converts no value.
      expect(stepsOf('$form.list.map(b => $form.digits)', { list: [1, 2, 3], digits })).toBe(4);
    });

    it('counts each list that the function returns as a list that is converted to a text', () => {
      const sevens = Array.from({ length: 10 }, () => 7);

      // The call of `map` (1), and for each byte the call of the function (1) and the 10 items.
      expect(stepsOf('$form.bytes.map(b => $form.sevens)', { bytes: bytes(), sevens })).toBe(34);
    });

    it('counts each object that the function returns as an object that is converted', () => {
      // The call of `map` (1), and for each byte: 2 for the call of the function of 14 units,
      // the object (1), the call of its function (1), and the 5000 digits (51).
      expect(
        stepsOf('$form.bytes.map(b => ({ valueOf: () => $form.digits }))', {
          bytes: bytes(),
          digits,
        }),
      ).toBe(166);
    });

    it('stops a loop of conversions that the count of the calls does not stop', () => {
      const $form = { bytes: new Uint8Array(1000), digits: '1'.repeat(100_000) };

      // Each byte counts 1001 steps: the call, and 1000 for the 100000 digits.
      expect(stoppedBy('$form.bytes.map(b => $form.digits).length', scopeOf($form))).toBe(
        'EXPRESSION_TOO_MANY_STEPS',
      );
    });

    it('calls a function that is no arrow function with the arguments and the this value of map', () => {
      const calls: unknown[][] = [];
      const record = { a: 1 };
      const typedArray = new Uint8Array([7, 8]);
      const scope = {
        $form: { bytes: typedArray, record },
        $fn: {
          double(this: unknown, ...args: unknown[]) {
            calls.push([this, ...args]);
            return (args[0] as number) * 2;
          },
        },
      };

      expect(compileStrict('$form.bytes.map($fn.double, $form.record)')(scope)).toEqual(
        new Uint8Array([14, 16]),
      );
      expect(calls).toEqual([
        [record, 7, 0, typedArray],
        [record, 8, 1, typedArray],
      ]);
    });
  });

  describe('steps of trim', () => {
    it('counts 1 step for each 100 characters that it removes', () => {
      // The call (1), the text (5), and the 5000 removed characters (50).
      expect(stepsOf('$form.text.trim()', { text: ' '.repeat(5000) })).toBe(56);
      expect(stepsOf('$form.text.trim()', { text: '\u3000'.repeat(5000) })).toBe(56);
      // The call (1), the text (5), and 250 + 250 removed characters (5).
      expect(
        stepsOf('$form.text.trim()', {
          text: `${' '.repeat(250)}${textOf(4500)}${' '.repeat(250)}`,
        }),
      ).toBe(11);
      // The call (1). 99 removed characters round down to 0.
      expect(stepsOf('$form.text.trim()', { text: `${' '.repeat(99)}a` })).toBe(1);
    });

    it('counts the characters that trimStart and trimEnd remove', () => {
      // The check accepts these two methods only with the `warn` policy, whose warning has the
      // same count. The call (1), the text (5), and the 5000 removed characters (50).
      expect(stepsOf('$form.text.trimStart()', { text: ' '.repeat(5000) })).toBe(56);
      expect(stepsOf('$form.text.trimEnd()', { text: ' '.repeat(5000) })).toBe(56);
    });

    it('counts the characters that trimLeft and trimRight remove', () => {
      // The other names of `trimStart` and `trimEnd` have the same count.
      expect(stepsOf('$form.text.trimLeft()', { text: ' '.repeat(5000) })).toBe(56);
      expect(stepsOf('$form.text.trimRight()', { text: ' '.repeat(5000) })).toBe(56);
    });

    it('counts no removed character for a text without white space at its ends', () => {
      // The call (1) and the text (5).
      expect(stepsOf('$form.text.trim()', { text: `a${' '.repeat(4998)}a` })).toBe(6);
      // No other method of a text counts the difference of the lengths.
      expect(stepsOf('$form.text.slice(0, 1)', { text: ' '.repeat(5000) })).toBe(6);
    });

    it('stops a loop that removes white space, which builds no text', () => {
      const text =
        '[[0,1,2,3,4,5,6,7,8,9]].map(l => l.map(a => l.map(b => l.map(c => $form.spaces.trim()))))';

      // Each of the 1000 calls counts 1103: 2 for the function of 8 units, the call (1), the
      // text (100), and the 100000 removed characters (1000).
      expect(stoppedBy(text, scopeOf({ spaces: ' '.repeat(100_000) }))).toBe(
        'EXPRESSION_TOO_MANY_STEPS',
      );
    });
  });

  describe('steps of a search', () => {
    it('counts the places where the searched text fits for a search of a text in a text', () => {
      const $form = { text: textOf(100_000), searched: 'b'.repeat(20) };

      // The call (1), the text (100), 99981 places / 25 (3999), and 99981 places x 20
      // characters / 500 (3999).
      expect(stepsOf('$form.text.includes($form.searched)', $form)).toBe(8099);
      expect(stepsOf('$form.text.indexOf($form.searched)', $form)).toBe(8099);
    });

    it('counts 1 step for each 25 places for a searched text that is not empty', () => {
      const text = textOf(1001);

      // The call (1), the text (1), 1000 places / 25 (40), and 1000 x 2 / 500 (4).
      expect(stepsOf("$form.text.includes('ab')", { text })).toBe(46);
      // The call (1), the text (1), 1001 places / 25 (40.04), and 1001 places x 1 / 500 (2.002).
      expect(stepsOf("$form.text.includes('b')", { text })).toBe(44);
      // The call (1) and the text (1). An empty text is found at once.
      expect(stepsOf("$form.text.includes('')", { text })).toBe(2);
      // The call (1), the text (1), and 43 for the search: 999 places / 25 (39.96) and 999 x 2 /
      // 500 (3.996) add up to 43.956.
      expect(stepsOf("$form.text.includes('ab')", { text: textOf(1000) })).toBe(45);
    });

    it('counts few steps for a searched text that is close to the length of the text', () => {
      const stepsWith = (textLength: number, searchedLength: number) =>
        stepsOf('$form.text.includes($form.searched)', {
          text: textOf(textLength),
          searched: 'b'.repeat(searchedLength),
        });

      // The call (1), the text (25), 5001 places / 25 (200), and 5001 x 20000 / 500 (200040).
      expect(stepsWith(25_000, 20_000)).toBe(200_266);
      // The call (1), the text (22), and 1 place x 22500 / 500 (45).
      expect(stepsWith(22_500, 22_500)).toBe(68);
      // The call (1), and 1 place / 25 with 1 place x 499 / 500, which is 1.038 steps (1).
      expect(stepsWith(499, 499)).toBe(2);
      // The call (1), the text (100), 10001 places / 25 (400), and 10001 x 90000 / 500
      // (1800180).
      expect(stepsWith(100_000, 90_000)).toBe(1_800_681);
    });

    it('runs a search for a text of 20000 characters in a text of 25000 to the end', () => {
      const $form = { text: `${textOf(5000)}${'b'.repeat(20_000)}`, searched: 'b'.repeat(20_000) };

      expect(compileStrict('$form.text.includes($form.searched)')(scopeOf($form))).toBe(true);
      expect(compileStrict('$form.text.lastIndexOf($form.searched)')(scopeOf($form))).toBe(5000);
    });

    it('counts a searched value that is no text and no object with the length of its text', () => {
      const text = '1'.repeat(100_000);
      const stepsWith = (searched: unknown) =>
        stepsOf('$form.text.includes($form.searched)', { text, searched });

      // The call (1), the text (100), and 4799 for the search: 99997 places / 25 (3999.88) and
      // 99997 x 4 / 500 (799.976) add up to 4799.856. "1e-7", "true" and "null" have 4 characters.
      // 1e-7 is no safe integer, so its text counts 2 more.
      expect(stepsWith(1e-7)).toBe(4902);
      expect(stepsWith(true)).toBe(4900);
      expect(stepsWith(null)).toBe(4900);
      // "undefined" has 9 characters: 99992 places / 25 (3999.68) and 99992 x 9 / 500 (1799.856)
      // add up to 5799.536.
      expect(stepsWith(undefined)).toBe(5900);
      expect(stepsOf('$form.text.includes()', { text })).toBe(5900);
      expect(stepsOf('$form.text.indexOf()', { text })).toBe(5900);
      // "12" has 2 characters: 99999 places / 25 (3999.96) and 99999 x 2 / 500 (399.996) add up
      // to 4399.956.
      expect(stepsWith(BigInt(12))).toBe(4500);
      // "5" has 1 character: the call (1), the text (100), 100000 places / 25 (4000), and
      // 100000 x 1 / 500 (200).
      expect(stepsWith(5)).toBe(4301);
    });

    it('counts 1 step for each 25 places for a searched text of 1 character', () => {
      const text = textOf(100_000);

      // The call (1), the text (100), 100000 places / 25 (4000), and 100000 x 1 / 500 (200).
      // V8 can stop at each place of a text with two bytes for each character.
      expect(stepsOf("$form.text.includes('b')", { text })).toBe(4301);
      expect(stepsOf("$form.text.indexOf('b')", { text })).toBe(4301);
    });

    it('stops two loops that search a text of 999 characters for 2 characters', () => {
      const rows = Array.from({ length: 300 }, () => 0);
      const text = "$form.rows.map(a => $form.rows.map(b => $form.text.includes('xy'))).length";

      // Each of the 90000 searches counts 43, and the read of the text counts 0.
      expect(stoppedBy(text, scopeOf({ rows, text: textOf(999) }))).toBe(
        'EXPRESSION_TOO_MANY_STEPS',
      );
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

      // The call (1), the text (100), the 10 numbers, 99982 places / 25 (3999), and 99982 x 19
      // / 500 for the text "7,7,7,7,7,7,7,7,7,7" (3799).
      expect(stepsOf('$form.text.includes($form.sevens)', $form)).toBe(7909);
    });

    it('does not count the searched text of a text as a text that is converted to a number', () => {
      const $form = { text: textOf(100_000), searched: 'b'.repeat(5000) };

      // The call (1), the text (100), 95001 places / 25 (3800), and 95001 x 5000 / 500 (950010).
      // As a number, the 5000 characters would count 50 more.
      expect(stepsOf('$form.text.includes($form.searched)', $form)).toBe(953_911);
      expect(stepsOf('$form.text.indexOf($form.searched)', $form)).toBe(953_911);
      expect(stepsOf('$form.text.lastIndexOf($form.searched)', $form)).toBe(953_911);
    });

    it('counts no search for a searched text that is longer than the text', () => {
      // The call (1). JavaScript does not search.
      expect(stepsOf("'abc'.includes($form.long)", { long: textOf(5000) })).toBe(1);
      // The searched text has the length of the text, so it fits at 1 place: the call (1), the
      // text (5), and 1 x 5000 / 500 (10).
      expect(
        stepsOf('$form.long.includes($form.same)', { long: textOf(5000), same: textOf(5000) }),
      ).toBe(16);
    });

    it('counts the start index of a search as a value that is converted to a number', () => {
      const digits = '0'.repeat(5000);

      // The call (1), and the 5000 digits of the start index (51).
      expect(stepsOf("'abc'.indexOf('b', $form.digits)", { digits })).toBe(52);
      expect(stepsOf('$form.three.indexOf(1, $form.digits)', { digits, three: [1, 2, 3] })).toBe(
        52,
      );
      expect(stepsOf('$form.three.includes(1, $form.digits)', { digits, three: [1, 2, 3] })).toBe(
        52,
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

    it('counts 1 step for each 200 items of a typed array that a method searches for a text', () => {
      const ids = new Float64Array(10_000);

      // The call (1), and 10000 / 200 (50). V8 compares no item of a typed array with a text.
      expect(stepsOf('$form.ids.includes($form.id)', { ids, id: '5' })).toBe(51);
      expect(stepsOf('$form.ids.indexOf($form.id)', { ids, id: '5' })).toBe(51);
      expect(stepsOf('$form.ids.includes($form.id)', { ids, id: 5 })).toBe(51);
    });

    it('counts 1 step for each 10 items and the length of the text for a text that a list is searched for', () => {
      const ids = Array.from({ length: 5000 }, () => textOf(36));

      // The call (1), 5000 items / 10 (500), and 5000 x 36 characters / 500 (360).
      expect(stepsOf('$form.ids.includes($form.id)', { ids, id: 'b'.repeat(36) })).toBe(861);
      expect(stepsOf('$form.ids.indexOf($form.id)', { ids, id: 'b'.repeat(36) })).toBe(861);
      expect(stepsOf('$form.ids.lastIndexOf($form.id)', { ids, id: 'b'.repeat(36) })).toBe(861);
      // The call (1), and 5000 items / 10 (500). An empty text has no characters.
      expect(stepsOf("$form.ids.includes('')", { ids })).toBe(501);
      // The call (1). The 3 items and their 3 characters are less than one step.
      expect(stepsOf("$form.words.includes('b')", { words: ['a', 'b', 'c'] })).toBe(1);
    });

    it('adds up the items of the small lists that one evaluation searches for a text', () => {
      const rows = Array.from({ length: 100 }, () => 'abcde');
      const words = ['fghij', 'klmno', 'pqrst', 'uvwxy', 'zabcd'];

      // The call of `map` (1), 100 calls of the function of 6 units (100), 100 calls of
      // `includes` (100), 500 items / 10 (50), and 2500 characters / 500 (5).
      expect(stepsOf('$form.rows.map(row => $form.words.includes(row))', { rows, words })).toBe(
        256,
      );
      // A searched number counts 1 step for each 200 items of one list, so 5 items count 0.
      expect(stepsOf('$form.rows.map(row => $form.words.includes(5))', { rows, words })).toBe(201);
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

    it('measures the text of each item when the separator is an object', () => {
      const items = [{ toString: () => textOf(5000) }];

      // The key of the object literal (1), and the text of the item (5000).
      expect(builtOf("$form.items.join({ toString: () => '-' })", { items })).toBe(5001);
    });

    it('measures the text of an object item without a separator and with a text separator', () => {
      const items = [{ toString: () => textOf(5000) }];

      expect(builtOf('$form.items.join()', { items })).toBe(5000);
      expect(builtOf("$form.items.join('-')", { items })).toBe(5000);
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

  describe('the text of a chain of +', () => {
    // V8 keeps the text of a `+` as a pair of its two parts. A read of the first character makes
    // V8 write the text in one part, so the texts of these reads are the texts that are joined.
    const textsJoinedBy = (text: string, $form: Record<string, unknown>): string[] => {
      const evaluate = compileStrict(text);
      const read = vi.spyOn(String.prototype, 'charCodeAt');
      try {
        evaluate(scopeOf($form));
        return read.mock.contexts.map((context) => String(context));
      } finally {
        read.mockRestore();
      }
    };
    const $form = { a: 'aaaaa', b: 'bbbbb', c: 'ccccc' };

    it('joins the parts of the text of the outermost + of a chain', () => {
      expect(textsJoinedBy('$form.a + $form.b + $form.c', $form)).toEqual(['aaaaabbbbbccccc']);
      expect(textsJoinedBy('($form.a + $form.b) + $form.c', $form)).toEqual(['aaaaabbbbbccccc']);
      expect(textsJoinedBy('$form.a + ($form.b + $form.c)', $form)).toEqual(['aaaaabbbbbccccc']);
      expect(textsJoinedBy('`${$form.a}` + $form.b + $form.c', $form)).toEqual(['aaaaabbbbbccccc']);
    });

    it('joins no text of a + in a group that is an operand of another +', () => {
      // The text of the group has 14 characters.
      const long = { a: 'aaaaaaa', b: 'bbbbbbb', c: 'c' };

      expect(textsJoinedBy('($form.a + $form.b) + $form.c', long)).toEqual(['aaaaaaabbbbbbbc']);
      expect(textsJoinedBy('$form.c + ($form.a + $form.b)', long)).toEqual(['caaaaaaabbbbbbb']);
    });

    it('joins the parts of the text of a + whose result is no operand of another +', () => {
      const pair = { a: 'aaaaaaa', b: 'bbbbbbb' };

      expect(textsJoinedBy('$fn.pass($form.a + $form.b) + $form.a', pair)).toEqual([
        'aaaaaaabbbbbbb',
        'aaaaaaabbbbbbbaaaaaaa',
      ]);
      expect(textsJoinedBy('[$form.a + $form.b][0] + $form.a', pair)).toEqual([
        'aaaaaaabbbbbbb',
        'aaaaaaabbbbbbbaaaaaaa',
      ]);
    });

    it('joins no text of fewer than 13 characters, and no sum of numbers', () => {
      // V8 writes a text of fewer than 13 characters in one part.
      expect(textsJoinedBy('$form.a + $form.b', { a: 'aaaaaa', b: 'bbbbbb' })).toEqual([]);
      expect(textsJoinedBy('$form.a + $form.b', { a: 5, b: 6 })).toEqual([]);
      expect(textsJoinedBy('+$form.a', { a: textOf(20) })).toEqual([]);
    });

    it('joins the text of each call of a reduce that adds to one text', () => {
      const chain = [0, 0, 0];

      expect(
        textsJoinedBy("$form.chain.reduce((acc, c) => acc + 'x' + 'x', 'aaaaaaaaaaaaa')", {
          chain,
        }),
      ).toEqual(['aaaaaaaaaaaaaxx', 'aaaaaaaaaaaaaxxxx', 'aaaaaaaaaaaaaxxxxxx']);
    });

    it('gives the text of the chain, and counts it as before', () => {
      expect(compileStrict('$form.a + $form.b + $form.c')(scopeOf($form))).toBe('aaaaabbbbbccccc');
      expect(builtOf('$form.a + $form.b + $form.c', $form)).toBe(15);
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

  describe('a list of the host with a length that is not a finite number', () => {
    // A `Proxy` of an empty list with the length. Its trap throws after 1000 reads of an item, so
    // a search that no count stops ends with that error.
    const listWithLength = (length: unknown): unknown[] => {
      let reads = 0;
      return new Proxy([], {
        get(target, key) {
          if (key === 'length') {
            return length;
          }
          reads += 1;
          if (reads > 1000) {
            throw new Error('1000 reads of an item, and no stop');
          }
          return Reflect.get(target, key) as unknown;
        },
      });
    };

    it('stops a search for a text in a list whose length is Infinity at once', () => {
      expect(
        stoppedBy("$form.list.includes('x')", scopeOf({ list: listWithLength(Infinity) })),
      ).toBe('EXPRESSION_TOO_MANY_STEPS');
      expect(stoppedBy("$form.list.indexOf('')", scopeOf({ list: listWithLength(Infinity) }))).toBe(
        'EXPRESSION_TOO_MANY_STEPS',
      );
    });

    it('stops at a length that is no number', () => {
      const text = '$form.list.join()';

      // JavaScript reads the length "abc" as 0.
      expect(compile(parse(text))(scopeOf({ list: listWithLength('abc') }))).toBe('');
      expect(stoppedBy(text, scopeOf({ list: listWithLength('abc') }))).toBe(
        'EXPRESSION_TOO_MANY_STEPS',
      );
    });

    it('keeps the step limit after a search in a typed array whose length is Infinity', () => {
      const bytes = new Uint8Array(4);
      Object.defineProperty(bytes, 'length', { get: () => Infinity });
      const text = "[$form.bytes.includes('x'), $form.rows.map(row => row).length]";
      const $form = { bytes, rows: [1, 2, 3] };

      expect(stoppedBy(text, scopeOf($form), { ...NO_LIMITS, maxSteps: 100 })).toBe(
        'EXPRESSION_TOO_MANY_STEPS',
      );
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
      // A list of prices counts more than 1 step for each item, so the message names that count.
      expect(rejection.issue.message).toContain(
        'A number that is not a safe integer, such as 19.99, counts up to 1 step',
      );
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
      ['+$form.digits', { digits: '1'.repeat(5000) }],
      ['$form.record[$form.long]', { record: { a: 1 }, long: textOf(5000) }],
      ['({ [$form.long]: 1 })', { long: textOf(5000) }],
      ['({ ...$form.record })', { record: { a: 1 } }],
      ['[...$form.rows]', { rows: Array.from({ length: 5000 }, () => 1) }],
    ])('runs %s with no count after the one warning', (text, $form) => {
      vi.spyOn(console, 'warn').mockImplementation(() => undefined);
      const evaluate = compileWarn(text, { maxSteps: 0, maxBuiltSize: 0 });
      const expected = compile(parse(normalizeArrayIndexes(text)))(scopeOf($form));

      expect(evaluate(scopeOf($form))).toEqual(expected);
      // The first evaluation printed the warning, so the second one has no count.
      expect(evaluate(scopeOf($form))).toEqual(expected);
    });

    it('converts an item of a list one time after the one warning', () => {
      vi.spyOn(console, 'warn').mockImplementation(() => undefined);
      let conversions = 0;
      const item = {
        toString: () => {
          conversions += 1;
          return 'x';
        },
      };
      const evaluate = compileWarn('`${$form.items}`', { maxSteps: 0, maxBuiltSize: 0 });

      // The count measures the list before the template converts it, and prints the warning.
      expect(evaluate(scopeOf({ items: [item] }))).toBe('x');
      expect(conversions).toBe(2);
      // After the warning there is no count, so no measure.
      expect(evaluate(scopeOf({ items: [item] }))).toBe('x');
      expect(conversions).toBe(3);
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
      const arrowFunctionWith = (maxSteps: number) =>
        compileStrict('value => [$fn.one(), $fn.one(), value]', { ...NO_LIMITS, maxSteps })(
          scopeOf(),
        ) as (value: number) => unknown;
      const arrowFunction = arrowFunctionWith(4);

      // Each call counts from zero: 2 for the call of the function of 11 units, and its 2 calls
      // of `one`.
      expect(arrowFunction(1)).toEqual([1, 1, 1]);
      expect(arrowFunction(2)).toEqual([1, 1, 2]);
      expect(() => arrowFunctionWith(3)(1)).toThrow(ExpressionRejectedError);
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

      it('gives a warn function no count in the strict evaluation that calls it', () => {
        const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
        const stored = compileWith(threeCalls, 'warn', { ...NO_LIMITS, maxSteps: 2 })(scopeOf());
        const evaluate = compileWith('$fn.stored()', 'strict', { ...NO_LIMITS, maxSteps: 1 });

        // The strict evaluation counts only its call of `stored`.
        expect(evaluate({ $fn: { stored } })).toEqual([1, 1, 1]);
        // Outside dev mode a warn expression has no count, so it has none inside a strict
        // evaluation.
        expect(warn).not.toHaveBeenCalled();
        // Outside a strict evaluation the function has a count of its own.
        expect((stored as () => unknown)()).toEqual([1, 1, 1]);
        expect(warn).toHaveBeenCalledTimes(1);
        expect(warn.mock.calls[0][0]).toContain(`Expression "${threeCalls}"`);
      });

      it('gives a warn evaluation that a host starts inside a strict evaluation no count', () => {
        const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
        const inner = compileWith('[$fn.one(), $fn.one()]', 'warn', { ...NO_LIMITS, maxSteps: 0 });
        const $fn = { one: () => 1, inner: () => inner({ $fn: { one: () => 1 } }) };

        expect(compileWith('$fn.inner()', 'strict', NO_LIMITS)({ $fn })).toEqual([1, 1]);
        expect(warn).not.toHaveBeenCalled();
        expect($fn.inner()).toEqual([1, 1]);
        expect(warn).toHaveBeenCalledTimes(1);
      });

      it('gives a warn function no count while a strict function that a warn evaluation called runs', () => {
        vi.spyOn(console, 'warn').mockImplementation(() => undefined);
        const tick = compileWith('() => 1', 'strict', NO_LIMITS)(scopeOf()) as () => unknown;
        // The items are getters that call the strict function `tick`.
        const items: unknown[] = [];
        for (let index = 0; index < 3; index += 1) {
          Object.defineProperty(items, index, { get: () => tick(), enumerable: true });
        }
        // The warn evaluation calls the strict function `strictCall`, which calls a function of
        // the warn expression, which converts the list.
        const text = "$fn.strictCall(() => $form.items.join('-'))";
        const stepsOfStrictCall = (evaluate: (scope: unknown) => unknown) =>
          lowestLimit((maxSteps) => {
            const strictCall = compileWith('callback => callback()', 'strict', {
              ...NO_LIMITS,
              maxSteps,
            })(scopeOf());
            try {
              evaluate({ $fn: { strictCall }, $form: { items } });
              return false;
            } catch (error) {
              if (error instanceof ExpressionRejectedError) {
                return true;
              }
              throw error;
            }
          });

        // The call of `strictCall`, its call of the function, and the 3 calls of `tick`.
        expect(stepsOfStrictCall(compile(parse(text)))).toBe(5);
        expect(stepsOfStrictCall(compileWith(text, 'warn', NO_LIMITS))).toBe(5);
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

      describe('a strict function that a warn function calls in a strict evaluation', () => {
        // The function of the warn expression calls its argument for each of 3 rows.
        const loopText = 'callback => $form.rows.map(row => callback(row))';
        const loopScope = { $form: { rows: [1, 2, 3] } };
        const strictText = '$fn.loop(row => $fn.one())';
        const stoppedWith = (loop: unknown, maxSteps: number) =>
          stoppedBy(strictText, { $fn: { loop, one: () => 1 } }, { ...NO_LIMITS, maxSteps });

        // The strict evaluation counts 7: its call of `loop`, and for each of the 3 rows the call
        // of its function and the call of `one`.
        it('counts the function in the strict evaluation', () => {
          vi.spyOn(console, 'warn').mockImplementation(() => undefined);
          const loop = compileWith(loopText, 'warn', NO_LIMITS)(loopScope);

          expect(stoppedWith(loop, 7)).toBeUndefined();
          expect(stoppedWith(loop, 6)).toBe('EXPRESSION_TOO_MANY_STEPS');
        });

        it('counts the function in the strict evaluation after the warning of the warn expression', () => {
          const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
          const loop = compileWith(loopText, 'warn', { ...NO_LIMITS, maxSteps: 0 })(loopScope) as (
            callback: (row: number) => unknown,
          ) => unknown;
          // This call passes the limit of the warn expression, which prints its one warning.
          loop((row) => row);
          expect(warn).toHaveBeenCalledTimes(1);

          expect(stoppedWith(loop, 7)).toBeUndefined();
          expect(stoppedWith(loop, 6)).toBe('EXPRESSION_TOO_MANY_STEPS');
          expect(warn).toHaveBeenCalledTimes(1);
        });

        it('counts the function in the strict evaluation when the warn expression has no count', () => {
          // Outside dev mode, a warn expression is compiled without the limits.
          const loop = compile(parse(loopText))(loopScope);

          expect(stoppedWith(loop, 7)).toBeUndefined();
          expect(stoppedWith(loop, 6)).toBe('EXPRESSION_TOO_MANY_STEPS');
        });

        it('gives the warn function no count in the strict evaluation', () => {
          const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
          // With a count, the function of the warn expression counts 9 steps: 2 for its call, as
          // a function of 13 units, the call of `map`, and for each of the 3 rows the call of its
          // inner function of 5 units and the call of `callback`. Its limit is 6.
          const loop = compileWith(loopText, 'warn', { ...NO_LIMITS, maxSteps: 6 })(loopScope);

          expect(stoppedWith(loop, 7)).toBeUndefined();
          expect(warn).not.toHaveBeenCalled();
        });
      });

      describe('a strict function that is the toString of an item of a warn expression', () => {
        // The function of the warn expression writes its argument as a text. With a count, it
        // measures a list before JavaScript converts the list. Inside a strict evaluation, it has
        // no count.
        const showText = 'list => `${list}`';
        const withCount = () => compileWith(showText, 'warn', NO_LIMITS)(scopeOf());
        // Outside dev mode, a warn expression is compiled without the limits.
        const withoutCount = () => compile(parse(showText))(scopeOf());
        const one = () => 1;
        const stepsWith = (text: string, $fn: Record<string, unknown>, $form = {}) =>
          lowestLimit(
            (maxSteps) => stoppedBy(text, { $fn, $form }, { ...NO_LIMITS, maxSteps }) !== undefined,
          );

        it('counts the function one time in the strict evaluation', () => {
          const text = '$fn.show([{ toString: () => $fn.one() }])';

          // The call of `show`, the call of the function of 3 units, and the call of `one`.
          expect(stepsWith(text, { show: withoutCount(), one })).toBe(3);
          expect(stepsWith(text, { show: withCount(), one })).toBe(3);
        });

        it('counts what the function builds one time in the strict evaluation', () => {
          const text = '$fn.show([{ toString: () => `${$fn.one()}!` }])';
          const builtWith = (show: unknown) =>
            lowestLimit(
              (maxBuiltSize) =>
                stoppedBy(text, { $fn: { show, one } }, { ...NO_LIMITS, maxBuiltSize }) !==
                undefined,
            );

          // The list, the object, and the 2 characters of the template.
          expect(builtWith(withoutCount())).toBe(4);
          expect(builtWith(withCount())).toBe(4);
        });

        it('counts a short text that the function converts one time in the strict evaluation', () => {
          const text =
            '[$fn.show([{ toString: () => $form.half - 0 }]), $form.half - 0, $form.half - 0]';
          const $form = { half: '1'.repeat(50) };

          // The call of `show`, the call of the function of 4 units, 150 converted characters
          // (1.5), and 3 texts of 20 or more characters (3).
          expect(stepsWith(text, { show: withoutCount() }, $form)).toBe(6);
          expect(stepsWith(text, { show: withCount() }, $form)).toBe(6);
        });

        it('goes on with the count of the strict evaluation after the measure', () => {
          const text = '[$fn.one(), $fn.show([{ toString: () => $fn.one() }]), $fn.one()]';

          expect(stepsWith(text, { show: withoutCount(), one })).toBe(5);
          expect(stepsWith(text, { show: withCount(), one })).toBe(5);
        });

        it('calls the function one time, when JavaScript converts the item', () => {
          let calls = 0;
          const count = () => {
            calls += 1;
            return calls;
          };
          const evaluate = compileWith(
            '$fn.show([{ toString: () => $fn.count() }])',
            'strict',
            NO_LIMITS,
          );

          expect(evaluate({ $fn: { show: withCount(), count } })).toBe('1');
          expect(calls).toBe(1);
        });

        it('counts a list that the function converts one time in the strict evaluation', () => {
          const text = '$fn.show([{ toString: () => $form.words.join() }])';
          const $form = { words: ['a', 'b', 'c'] };

          // The call of `show`, the call of the function of 4 units, the call of `join` and the 3
          // words.
          expect(stepsWith(text, { show: withoutCount() }, $form)).toBe(6);
          expect(stepsWith(text, { show: withCount() }, $form)).toBe(6);
        });

        it('gives the warn expression no count inside the strict evaluation', () => {
          const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
          const text = "$fn.show([{ toString: () => $fn.one() }, 'abcdef'])";
          const show = compileWith(showText, 'warn', { ...NO_LIMITS, maxBuiltSize: 0 })(scopeOf());

          expect(stoppedBy(text, { $fn: { show, one } }, NO_LIMITS)).toBeUndefined();
          expect(warn).not.toHaveBeenCalled();
        });

        it('converts an object item in the measure of the warn expression outside a strict evaluation', () => {
          const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
          const list = [{ toString: () => 1 }, 'abcdef'];
          const showWith = (maxBuiltSize: number) =>
            compileWith(showText, 'warn', { ...NO_LIMITS, maxBuiltSize })(scopeOf()) as (
              list: unknown[],
            ) => unknown;

          // The measure and the template count the 8 characters of "1,abcdef" each.
          expect(showWith(16)(list)).toBe('1,abcdef');
          expect(warn).not.toHaveBeenCalled();
          expect(showWith(15)(list)).toBe('1,abcdef');
          expect(warn).toHaveBeenCalledTimes(1);
          expect(warn.mock.calls[0][0]).toContain('built more than 15 characters');
        });

        it('counts a list that a stored strict function converts as without the measure', () => {
          // The call of the function of 4 units, the call of `join` and the 3 words.
          const limits = { ...NO_LIMITS, maxSteps: 5 };
          const stored = compileWith(
            '() => $form.words.join()',
            'strict',
            limits,
          )(scopeOf({ words: ['a', 'b', 'c'] }));
          const show = withCount() as (list: unknown[]) => unknown;

          // No strict evaluation runs, so the measure calls the function, which has a count of
          // its own. The list that the warn expression measures is no list in conversion for that
          // count: outside dev mode the limit code never sees the list.
          expect(show([{ toString: stored }])).toBe('a,b,c');
        });

        it('counts the calls before an item whose conversion throws one time', () => {
          const failing = {
            toString: () => {
              throw new RangeError('The conversion failed.');
            },
          };
          const guarded = (callback: () => unknown) => {
            try {
              return callback();
            } catch {
              return 'no text';
            }
          };
          const text =
            '[$fn.guarded(() => $fn.show([{ toString: () => $fn.one() }, $fn.failing])), $fn.one()]';

          // JavaScript converts the first item and stops at the second one: the call of
          // `guarded`, 3 for the call of its function of 21 units, the call of `show`, the call
          // of the function of 3 units and its call of `one`, and the last call of `one`.
          expect(stepsWith(text, { show: withoutCount(), one, guarded, failing })).toBe(8);
          expect(stepsWith(text, { show: withCount(), one, guarded, failing })).toBe(8);
        });

        it('counts the function two times when the measure is of a strict expression', () => {
          const show = compileWith(showText, 'strict', NO_LIMITS)(scopeOf());

          // The measure and the conversion of JavaScript call the function, in dev mode and
          // outside dev mode: the call of `show`, the call of its function of 3 units, the item
          // of the list, and two times the call of the function and of `one`.
          expect(stepsWith('$fn.show([{ toString: () => $fn.one() }])', { show, one })).toBe(7);
        });
      });

      describe('a list whose item converts the list with a strict function', () => {
        // S writes its argument as a text. The first item of the list calls S with the list, so
        // JavaScript converts the list inside its own conversion, where the list is an empty text.
        // S then counts the 51 items and its calls: 54 steps when the warn expression has no count.
        const numbers = Array.from({ length: 50 }, (_unused, index) => index % 10);
        const warnText = '`${$form.list}`';
        const showWithLimit = (maxSteps: number) =>
          compileWith('list => `${list}`', 'strict', { ...NO_LIMITS, maxSteps })(scopeOf()) as (
            list: unknown[],
          ) => unknown;
        const resultOf = (evaluate: (scope: unknown) => unknown, list: unknown[]): unknown => {
          try {
            return evaluate({ $form: { list } });
          } catch (error) {
            if (error instanceof ExpressionRejectedError) {
              return error.issue.code;
            }
            throw error;
          }
        };

        it('gives the text of JavaScript when the item is an object with a toString', () => {
          const listWith = (show: (list: unknown[]) => unknown): unknown[] => {
            const list: unknown[] = [];
            list.push({ toString: () => show(list) }, ...numbers);
            return list;
          };
          const expected = `,${numbers.join(',')}`;

          expect(resultOf(compile(parse(warnText)), listWith(showWithLimit(54)))).toBe(expected);
          expect(resultOf(compile(parse(warnText)), listWith(showWithLimit(53)))).toBe(
            'EXPRESSION_TOO_MANY_STEPS',
          );
          // With a count, the measure of the warn expression calls S one time more. That
          // evaluation of S ends only the measure.
          const withCount = compileWith(warnText, 'warn', NO_LIMITS);
          expect(resultOf(withCount, listWith(showWithLimit(54)))).toBe(expected);
          expect(resultOf(withCount, listWith(showWithLimit(53)))).toBe(
            'EXPRESSION_TOO_MANY_STEPS',
          );
        });

        it('gives the text of JavaScript when the item is a getter', () => {
          const listWith = (show: (list: unknown[]) => unknown): unknown[] => {
            const list: unknown[] = [];
            Object.defineProperty(list, 0, {
              get: () => show(list),
              enumerable: true,
              configurable: true,
            });
            list.push(...numbers);
            return list;
          };
          const expected = `,${numbers.join(',')}`;
          const withCount = compileWith(warnText, 'warn', NO_LIMITS);

          expect(resultOf(compile(parse(warnText)), listWith(showWithLimit(54)))).toBe(expected);
          expect(resultOf(withCount, listWith(showWithLimit(54)))).toBe(expected);
          expect(resultOf(withCount, listWith(showWithLimit(53)))).toBe(
            'EXPRESSION_TOO_MANY_STEPS',
          );
        });
      });

      describe('a list of getters that a warn function gets in a strict evaluation', () => {
        // The strict expression gives the warn function a list whose items are getters, and each
        // getter calls an arrow function of the strict expression.
        const text = '$fn.show($fn.lazy(() => $fn.one(), 3))';
        const joinText = "list => list.join('-')";
        const lazy = (callback: () => unknown, count: number): unknown[] => {
          const list: unknown[] = [];
          for (let index = 0; index < count; index += 1) {
            Object.defineProperty(list, index, { get: () => callback(), enumerable: true });
          }
          return list;
        };

        it('reads each item one time, as when the warn expression has no count', () => {
          let calls = 0;
          const one = () => {
            calls += 1;
            return 1;
          };
          const stepsWith = (show: unknown) =>
            lowestLimit(
              (maxSteps) =>
                stoppedBy(text, { $fn: { show, lazy, one } }, { ...NO_LIMITS, maxSteps }) !==
                undefined,
            );
          const withoutCount = compile(parse(joinText))(scopeOf());
          const withCount = compileWith(joinText, 'warn', NO_LIMITS)(scopeOf());

          // The calls of `show` and `lazy`, and for each getter the call of the arrow function of
          // 3 units and its call of `one`.
          expect(stepsWith(withoutCount)).toBe(8);
          expect(stepsWith(withCount)).toBe(8);
          calls = 0;
          expect(compileStrict(text, NO_LIMITS)({ $fn: { show: withCount, lazy, one } })).toBe(
            '1-1-1',
          );
          expect(calls).toBe(3);
        });
      });

      it('ends the measure of a warn expression at an error, and JavaScript throws the error', () => {
        let calls = 0;
        const failing = {
          toString: () => {
            calls += 1;
            throw new RangeError('The conversion failed.');
          },
        };
        const evaluate = compileWith('`${$form.list}`', 'warn', NO_LIMITS);

        expect(() => evaluate({ $form: { list: ['a', failing] } })).toThrow(RangeError);
        // The measure converts the item, and then JavaScript converts it.
        expect(calls).toBe(2);
      });

      it('goes on with the count of a strict evaluation after a warn evaluation inside it', () => {
        vi.spyOn(console, 'warn').mockImplementation(() => undefined);
        const inner = compileWith('[$fn.one(), $fn.one()]', 'warn', NO_LIMITS);
        const $fn = { one: () => 1, inner: () => inner({ $fn: { one: () => 1 } }) };

        // The strict evaluation counts its 3 calls. The 2 calls of the warn evaluation are not
        // its steps.
        const text = '[$fn.one(), $fn.inner(), $fn.one()]';
        expect(stoppedBy(text, { $fn }, { ...NO_LIMITS, maxSteps: 3 })).toBeUndefined();
        expect(stoppedBy(text, { $fn }, { ...NO_LIMITS, maxSteps: 2 })).toBe(
          'EXPRESSION_TOO_MANY_STEPS',
        );
      });

      it('goes on with the count of a warn evaluation after a strict function that it calls', () => {
        const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
        const stored = compileWith('() => 1', 'strict', NO_LIMITS)(scopeOf());
        const evaluate = compileWith('[$fn.stored(), $fn.one(), $fn.one(), $fn.one()]', 'warn', {
          ...NO_LIMITS,
          maxSteps: 3,
        });

        // The call of `stored` and the 3 calls of `one` after it are 4 steps.
        expect(evaluate({ $fn: { stored, one: () => 1 } })).toEqual([1, 1, 1, 1]);
        expect(warn).toHaveBeenCalledTimes(1);
      });

      it('counts no separator of the join of a host when the measure of a warn expression ends at an error', () => {
        const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
        const own = Object.assign([1, 2, 3], { join: () => 0 });
        const separator: unknown[] = [];
        Object.defineProperty(separator, 0, {
          get: () => {
            throw new RangeError('The read failed.');
          },
        });
        // The 3 items are 3 characters, the limit, and the separator counts no characters.
        const evaluate = compileWith('$form.own.join($form.separator)', 'warn', {
          ...NO_LIMITS,
          maxBuiltSize: 3,
        });

        expect(evaluate(scopeOf({ own, separator }))).toBe(0);
        expect(warn).not.toHaveBeenCalled();
      });
    });
  });

  describe('the engine', () => {
    const parityScope = () => {
      let calls = 0;
      let matchReads = 0;
      // The labels of the calls of `$fn.note`, and the hints that `exotic` is converted with.
      const notes: string[] = [];
      const symbol = Symbol('a symbol');
      const list = [1, 2, 3];
      const detachedBuffer = new ArrayBuffer(2);
      const detached = new Uint8Array(detachedBuffer);
      structuredClone(detachedBuffer, { transfer: [detachedBuffer] });
      // A revoked `Proxy` throws a TypeError at each operation on it.
      const revocable = Proxy.revocable([1, 2, 3], {});
      revocable.revoke();
      const scope = {
        $form: {
          a: 6,
          b: 1.5,
          key: 'a',
          text: 'abc',
          digits: '42',
          none: undefined,
          empty: null,
          list,
          words: ['a', 'b', 'c'],
          nested: [[1, 2], [3], null, 'x'],
          record: { a: 1, b: 2, '1,2,3': 'by list', '2': 'by number' },
          symbol,
          amount: { valueOf: () => 5, toString: () => 'five' },
          counted: {
            toString: () => {
              calls += 1;
              return 'counted';
            },
          },
          big: BigInt(12),
          date: new Date(2026, 0, 1),
          pattern: /b/,
          bytes: new Uint8Array([1, 2, 3]),
          bigs: new BigInt64Array([BigInt(1), BigInt(2)]),
          exotic: {
            [Symbol.toPrimitive]: (hint: string) => {
              notes.push(hint);
              return hint === 'number' ? 2 : 'b';
            },
          },
          brokenExotic: { [Symbol.toPrimitive]: () => ({}) },
          wrongExotic: { [Symbol.toPrimitive]: 1 },
          plainExotic: { [Symbol.toPrimitive]: null, valueOf: () => 2 },
          // `includes` of a text reads `Symbol.match` to find a regular expression.
          matchable: {
            [Symbol.match]: true,
            toString: () => {
              notes.push('matchable');
              return 'b';
            },
          },
          notMatchable: Object.assign(/b/, { [Symbol.match]: false }),
          patternWithoutMatch: Object.assign(/b/, { [Symbol.match]: undefined }),
          // A regular expression is one also with another prototype.
          patternOfObject: Object.setPrototypeOf(/b/, Object.prototype) as object,
          // `Symbol.match` is true only at its first read.
          matchOnce: {
            get [Symbol.match]() {
              matchReads += 1;
              return matchReads === 1;
            },
            toString: () => 'b',
          },
          noBytes: new Uint8Array(0),
          detached,
          revoked: revocable.proxy,
          own: Object.assign([1, 2, 3], {
            slice: (...values: unknown[]) => values,
            join: (...values: unknown[]) => values,
            includes: (...values: unknown[]) => values,
            at: (...values: unknown[]) => values,
          }),
          ownWithItem: Object.assign(
            [
              {
                toString: () => {
                  notes.push('item');
                  return 'i';
                },
              },
            ],
            { join: (...values: unknown[]) => values },
          ),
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
          note: (label: string, value: unknown) => {
            notes.push(label);
            return value;
          },
          // A host function can add an item to a list of the data.
          grow: (value: unknown) => {
            notes.push('grow');
            list.push(4);
            return value;
          },
        },
        $log: (value: unknown) => {
          calls += 1;
          return value;
        },
      };
      return { scope, callsOf: () => calls, notesOf: () => notes };
    };

    /**
     * The value or the error of one compile and one evaluation, the count of the host calls that
     * ran, and the labels of the calls of `$fn.note` in their order.
     */
    const outcomeOf = (
      text: string,
      compileText: (ast: ReturnType<typeof parse>) => (scope: unknown) => unknown,
    ) => {
      const { scope, callsOf, notesOf } = parityScope();
      try {
        // `parse` is inside, because each compile gets a syntax tree of its own.
        const value = compileText(parse(normalizeArrayIndexes(text)))(scope);
        return { value, calls: callsOf(), notes: notesOf() };
      } catch (error) {
        const failure = error as Error;
        // An error of the engine has a text of its own. A TypeError of V8 quotes the source code.
        const message = failure.constructor === Error ? failure.message : undefined;
        return { error: failure.constructor.name, message, calls: callsOf(), notes: notesOf() };
      }
    };

    // Objects that an expression writes. Each conversion calls `$fn.note` with a label.
    const six = "({ valueOf: () => $fn.note('six', 6) })";
    const two = "({ valueOf: () => $fn.note('two', 2) })";
    const textB = "({ toString: () => $fn.note('b', 'b') })";
    const keyA = "({ toString: () => $fn.note('a', 'a') })";
    // `valueOf` gives a number and `toString` gives a text, so the result shows which one ran.
    const both = "({ valueOf: () => $fn.note('value', 2), toString: () => $fn.note('text', 'b') })";
    // `valueOf` gives an object, so JavaScript calls `toString` after it.
    const second =
      "({ valueOf: () => $fn.note('value', $form.record), toString: () => $fn.note('text', '2') })";
    const neither = '({ valueOf: () => $form.record, toString: () => $form.record })';
    // A method reads `undefined` as an argument that is not given, and not as the number 0.
    const nothing = '({ valueOf: () => $form.none, toString: () => $form.none })';
    const symbolOf = '({ valueOf: () => $form.symbol, toString: () => $form.symbol })';
    // `toString` gives an object, so JavaScript calls `valueOf` after it for a text.
    const textSecond =
      "({ toString: () => $fn.note('text', $form.record), valueOf: () => $fn.note('value', 'a') })";
    // JavaScript does not call a `valueOf` that is no function.
    const noValueOf = "({ valueOf: 5, toString: () => $fn.note('text', '7') })";

    const binaryOperators = [
      ...['-', '*', '/', '%', '**', '|', '&', '^', '<<', '>>', '>>>'],
      ...['<', '>', '<=', '>=', '==', '!=', '===', '!=='],
    ];

    it.each([
      // Both operands are evaluated before the left one is converted, and then the right one.
      ...binaryOperators.map(
        (operator) => `$fn.note('left', ${six}) ${operator} $fn.note('right', ${two})`,
      ),
      ...binaryOperators.map((operator) => `${six} ${operator} 4`),
      ...binaryOperators.map((operator) => `4 ${operator} ${two}`),
      ...binaryOperators.map((operator) => `${both} ${operator} ${second}`),
      ...binaryOperators.map((operator) => `$form.exotic ${operator} $form.date`),
      ...binaryOperators.map((operator) => `$form.list ${operator} ${two}`),
      ...binaryOperators.map((operator) => `$form.text ${operator} ${textB}`),
      ...binaryOperators.map((operator) => `$form.big ${operator} ${two}`),
      ...binaryOperators.map((operator) => `$form.symbol ${operator} ${two}`),
      ...binaryOperators.map((operator) => `${six} ${operator} ${symbolOf}`),
      ...binaryOperators.map((operator) => `${neither} ${operator} ${two}`),
      // Unary operators
      `-${six}`,
      `+${six}`,
      `~${six}`,
      `-${both}`,
      `+${second}`,
      `~${neither}`,
      '-$form.exotic',
      '+$form.date',
      `+${symbolOf}`,
      '+$form.brokenExotic',
      '+$form.wrongExotic',
      '+$form.plainExotic',
      `${noValueOf} - 1`,
      `+${noValueOf}`,
      // An object that == does not convert
      `${six} == $form.none`,
      `${six} == $form.empty`,
      `${six} == $form.record`,
      `$form.empty != ${six}`,
      `${six} == true`,
      "$form.amount == 'five'",
      '$form.amount == 5',
      '$form.date == $form.date',
      "$form.exotic == 'b'",
      // + and a template, where JavaScript converts the object
      `${six} + ${two}`,
      `${both} + ''`,
      `\`\${${both}}\``,
      '$form.exotic + 1',
      '`${$form.exotic}`',
      // Property keys
      `$form.record[${keyA}]`,
      `$form.record?.[${keyA}]`,
      `$form.none?.[${keyA}]`,
      `$form.record[${both}]`,
      `$form.record[${second}]`,
      `$form.record[${neither}]`,
      `$form.record[${symbolOf}]`,
      '$form.record[$form.exotic]',
      '$form.record[$form.date]',
      `$form.record[${textSecond}]`,
      "$form.record[{ toString: () => '__proto__' }]",
      `$fn.note('object', $form.record)[$fn.note('key', ${keyA})]`,
      `${keyA} in $form.record`,
      `${both} in $form.record`,
      `${symbolOf} in $form.record`,
      `${neither} in $form.record`,
      '$form.exotic in $form.record',
      `${keyA} in $form.a`,
      `${keyA} in $form.none`,
      `$fn.note('key', ${keyA}) in $fn.note('object', $form.record)`,
      '({ [$form.amount]: 1 })',
      // The searched value and the start index of a search in a text
      `$form.text.includes(${textB})`,
      `$form.text.indexOf(${textB})`,
      `$form.text.includes(${both})`,
      `$form.text.includes(${second})`,
      `$form.text.includes(${neither})`,
      `$form.text.includes(${symbolOf}, ${two})`,
      `$form.text.includes(${textB}, ${two})`,
      `$form.text.indexOf(${textB}, ${two})`,
      `$form.text.includes('c', ${two})`,
      '$form.text.includes($form.exotic)',
      '$form.text.includes($form.pattern)',
      `$form.text.includes($form.pattern, ${two})`,
      '$form.text.indexOf($form.pattern)',
      '$form.text.includes($form.matchable)',
      '$form.text.indexOf($form.matchable)',
      "'a/b/c'.includes($form.notMatchable)",
      '$form.text.includes($form.patternWithoutMatch)',
      '$form.text.includes($form.patternOfObject)',
      '$form.text.includes($form.matchOnce)',
      `$form.text.includes(${textSecond})`,
      `$form.text.includes($form.symbol, ${two})`,
      "'a,b'.includes($form.words)",
      "'1e-7'.includes(1e-7)",
      "'null'.includes($form.empty)",
      "'undefined'.includes()",
      "'undefined'.indexOf()",
      "'true'.includes(true)",
      "'x12'.includes($form.big)",
      "'x12'.indexOf($form.big, '1')",
      // Arguments that a method reads as numbers
      `$form.text.slice(${two})`,
      `$form.text.slice($fn.note('first', ${two}), $fn.note('last', ${six}))`,
      `$form.text.slice(0, 1, ${two})`,
      `$form.text.slice(${neither})`,
      `$form.text.slice(${symbolOf}, ${two})`,
      `$form.text.slice(0, ${nothing})`,
      '$form.text.slice(1, $form.none)',
      '$form.list.slice(1, $form.none)',
      `$form.text.slice($form.big, ${two})`,
      `$form.text.includes('c', ${nothing})`,
      `$form.text.at(${nothing})`,
      `$form.b.toFixed(${nothing})`,
      `$form.list.slice(0, ${nothing})`,
      `$form.list.at($form.big, ${two})`,
      `$form.list.includes(1, ${nothing})`,
      `$form.bytes.slice(0, ${nothing})`,
      `$form.text.at(${two})`,
      `$form.text.at(${both})`,
      `$form.text.trim(${two})`,
      `$form.text.toUpperCase(${two})`,
      `$form.b.toFixed(${two})`,
      `$form.b.toFixed(${second})`,
      '$form.b.toFixed($form.exotic)',
      `$form.list.slice(${two})`,
      `$form.list.slice(${two}, ${six})`,
      `$form.list.at(${two})`,
      `$form.list.at(${symbolOf})`,
      `$form.list.includes(3, ${two})`,
      `$form.list.indexOf(3, ${two})`,
      `[].includes(3, ${two})`,
      `[].indexOf(3, ${two})`,
      // Without a start index, `lastIndexOf` searches from the last item
      '[1, 2, 1].lastIndexOf(1)',
      `$form.list.includes(${six}, ${two})`,
      `$form.list.map(x => x, ${two})`,
      // A method of a list reads its length before the conversion that adds an item
      "$form.list.at({ valueOf: () => $fn.grow('-1') })",
      "$form.list.slice({ valueOf: () => $fn.grow('-1') })",
      "$form.list.includes(4, { valueOf: () => $fn.grow('-1') })",
      "$form.list.indexOf(4, { valueOf: () => $fn.grow('-1') })",
      "$form.list.join({ toString: () => $fn.grow('-') })",
      // A typed array without a buffer throws before the conversion
      `$form.detached.at(${two})`,
      `$form.detached.includes(1, ${two})`,
      `$form.detached.join(${textB})`,
      // The separator of join
      `$form.list.join(${textB})`,
      `[].join(${textB})`,
      `$form.list.join(${both})`,
      `$form.list.join(${neither})`,
      `$form.list.join(${symbolOf})`,
      `$form.list.join(${nothing})`,
      `$form.list.join(${textSecond})`,
      `[${textB}].join($form.symbol)`,
      `[${textB}].join(${symbolOf})`,
      `$form.bytes.map(b => ${nothing})`,
      `$form.record[${nothing}]`,
      `$form.text.includes(${nothing})`,
      '$form.list.join($form.symbol)',
      '$form.list.join($form.exotic)',
      '$form.list.join($form.words)',
      '$form.list.join($form.a)',
      // Typed arrays
      `$form.bytes.map(b => ${six})`,
      `$form.bytes.map(b => ({ valueOf: () => $fn.note('byte', b + 1) }))`,
      `$form.bytes.map(b => ${second})`,
      `$form.bytes.map(b => ${neither})`,
      `$form.bytes.map(b => ${symbolOf})`,
      "$form.bytes.map(b => '7')",
      '$form.bytes.map(b => $form.list)',
      '$form.bytes.map(b => $form.exotic)',
      '$form.bytes.map($fn.count)',
      '$form.bytes.map($fn.entries)',
      '$form.bytes.map($form.a)',
      '$form.bytes.map()',
      '$form.noBytes.map($form.a)',
      '$form.bytes.filter(b => $form.exotic)',
      `$form.bytes.slice(${two})`,
      `$form.bytes.at(${two})`,
      `$form.bytes.join(${textB})`,
      `$form.bytes.includes(3, ${two})`,
      "$form.bigs.map(b => '7')",
      '$form.bigs.map(b => 7)',
      `$form.bigs.map(b => ${symbolOf})`,
      // A method that a host wrote for its own list gets each argument as it is
      `$form.own.slice(${two}, ${six}).length`,
      `$form.own.join('-', ${two}).length`,
      `$form.own.includes(3, ${two}).length`,
      `$form.own.at(${two}).length`,
      // A value that the method does not convert
      `$form.own.join(${textB}).length`,
      `$form.own.join([${textB}]).length`,
      '$form.ownWithItem.join().length',
      `$form.text.trim([${textB}])`,
      `$form.list.slice(0, 1, [${textB}])`,
      '$form.text.trim($form.revoked)',
      '$form.list.slice(0, 1, $form.revoked)',
      "$form.text.includes('b', 0, $form.revoked)",
      '$form.list.indexOf(2, 0, $form.revoked)',
      '$form.a.toFixed(1, $form.revoked)',
    ])('gives the value, the error class and the order of calls of the engine for %s', (text) => {
      const plain = outcomeOf(text, (ast) => compile(ast));
      const limited = outcomeOf(text, (ast) => compileWithRunLimits(ast, text, 'strict'));

      expect(limited).toEqual(plain);
    });

    it.each([
      `${symbolOf} - 1`,
      '$form.symbol * 2',
      `$form.text.slice(${symbolOf})`,
      '$form.text.slice($form.big)',
      `$form.list.at(1, ${two}) + $form.list.at($form.big)`,
      `$form.list.join(${symbolOf})`,
      '$form.list.join($form.symbol)',
      `$form.text.includes(${symbolOf})`,
      '$form.text.indexOf($form.symbol)',
      '$form.text.includes($form.pattern)',
      '$form.text.includes($form.patternOfObject)',
      '$form.text.includes($form.matchOnce)',
      `$form.detached.at(${two})`,
      `$form.detached.join(${textB})`,
      `$form.list.at({ valueOf: () => $form.big })`,
      `+${neither}`,
      '+$form.brokenExotic',
      `$form.record[${neither}]`,
      `$form.bytes.map(b => ${symbolOf})`,
      '$form.revoked - 1',
      "$form.revoked + ''",
      '[$form.revoked].join()',
      '$form.record[$form.revoked]',
      '({ ...$form.revoked })',
      '$form.text.slice($form.revoked)',
    ])('throws the TypeError of JavaScript, with its message, for %s', (text) => {
      const failureOf = (
        compileText: (ast: ReturnType<typeof parse>) => (scope: unknown) => unknown,
      ): string => {
        try {
          compileText(parse(normalizeArrayIndexes(text)))(parityScope().scope);
          return 'no error';
        } catch (error) {
          return `${(error as Error).constructor.name}: ${(error as Error).message}`;
        }
      };
      const expected = failureOf((ast) => compile(ast));

      expect(expected).toMatch(/^TypeError: /);
      expect(failureOf((ast) => compileWithRunLimits(ast, text, 'strict'))).toBe(expected);
    });

    it('gives the tested conversions a value and an order of calls to compare', () => {
      const outcome = (text: string) => outcomeOf(text, (ast) => compile(ast));

      // The notes show that both operands are evaluated first, and which function converts.
      expect(outcome(`$fn.note('left', ${six}) - $fn.note('right', ${two})`)).toEqual({
        value: 4,
        calls: 0,
        notes: ['left', 'right', 'six', 'two'],
      });
      expect(outcome(`${both} * ${second}`).notes).toEqual(['value', 'value', 'text']);
      expect(outcome(`$form.record[${both}]`).notes).toEqual(['text']);
      expect(outcome('$form.exotic < $form.date').notes).toEqual(['number']);
      expect(outcome(`$form.text.includes($form.pattern, ${two})`)).toEqual({
        error: 'TypeError',
        message: undefined,
        calls: 0,
        notes: [],
      });
      expect(outcome(`[].includes(3, ${two})`).notes).toEqual([]);
      expect(outcome(`[].join(${textB})`).notes).toEqual(['b']);
      expect(outcome(`$form.own.slice(${two}, ${six}).length`)).toEqual({
        value: 2,
        calls: 0,
        notes: [],
      });
    });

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
      '-null',
      '+undefined',
      '`${null}${undefined}`',
      '$form.record[null]',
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

describe('compileAsTextWithRunLimits', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  const compileAsText = (
    text: string,
    policy: 'warn' | 'strict',
    limits: ExpressionRunLimits = EXPRESSION_RUN_LIMITS,
  ) => compileAsTextWithRunLimits(parse(normalizeArrayIndexes(text)), text, policy, limits);

  /** The code of the limit that stops one evaluation as a text, or undefined when it ends. */
  const textStoppedBy = (
    text: string,
    $form: Record<string, unknown>,
    limits: ExpressionRunLimits,
  ): ExpressionIssueCode | undefined => {
    try {
      compileAsText(text, 'strict', limits)(scopeOf($form));
      return undefined;
    } catch (error) {
      if (error instanceof ExpressionRejectedError) {
        return error.issue.code;
      }
      throw error;
    }
  };

  /** The steps that one evaluation as a text counts. */
  const stepsAsText = (text: string, $form: Record<string, unknown> = {}): number =>
    lowestLimit((maxSteps) => textStoppedBy(text, $form, { ...NO_LIMITS, maxSteps }) !== undefined);

  /** What one evaluation as a text counts as built. */
  const builtAsText = (text: string, $form: Record<string, unknown> = {}): number =>
    lowestLimit(
      (maxBuiltSize) => textStoppedBy(text, $form, { ...NO_LIMITS, maxBuiltSize }) !== undefined,
    );

  /**
   * An expression with no data whose result is a list in a list, `depth` times. Each list has the
   * list of the level below two times, so the text of the result has 2 to the power of `depth`,
   * minus 1, commas.
   */
  const listThatDoubles = (depth: number): string =>
    `[${Array.from({ length: depth }, () => 0).join(',')}].reduce((acc, row) => [acc, acc], [])`;

  describe('the text of a result', () => {
    it.each([
      ['a text', 'abc', 'abc'],
      ['an empty text', '', ''],
      ['a number', 19.99, '19.99'],
      ['zero', 0, '0'],
      ['false', false, 'false'],
      ['a list', ['a', 1, null, ['b', undefined]], 'a,1,,b,'],
      ['an object', { a: 1 }, '[object Object]'],
      ['a symbol', Symbol('mark'), 'Symbol(mark)'],
    ])('writes %s as String writes it', (_case, value, expected) => {
      expect(compileAsText('$form.value', 'strict')(scopeOf({ value }))).toBe(expected);
      expect(compileAsText('$form.value', 'warn')(scopeOf({ value }))).toBe(expected);
    });

    it.each([
      ['null', null],
      ['undefined', undefined],
    ])('writes no text for %s', (_case, value) => {
      expect(compileAsText('$form.value', 'strict')(scopeOf({ value }))).toBe('');
      expect(compileAsText('$form.value', 'warn')(scopeOf({ value }))).toBe('');
    });

    it('throws the error of a conversion that fails', () => {
      const withoutPrototype: unknown = Object.create(null);
      const errorOfJavaScript = new TypeError('Cannot convert object to primitive value');

      expect(() =>
        compileAsText('$form.value', 'strict')(scopeOf({ value: withoutPrototype })),
      ).toThrow(errorOfJavaScript);
      expect(() =>
        compileAsText('$form.value', 'warn')(scopeOf({ value: [withoutPrototype] })),
      ).toThrow(errorOfJavaScript);
    });
  });

  describe('steps and built size of the text', () => {
    it('counts 1 step for each item of a list, and the text of the list as built', () => {
      // The numbers 0 to 99: 190 digits and 99 commas.
      const rows = Array.from({ length: 100 }, (_unused, index) => index);

      expect(stepsAsText('$form.rows', { rows })).toBe(100);
      expect(builtAsText('$form.rows', { rows })).toBe(289);
    });

    it('counts 1 more step for an item that is a list, for each list around it', () => {
      const rows = [[1, 2], [[3]]];

      // 2 items. Then `[1, 2]`: 1 list around it and 2 items. Then `[[3]]`: 1 list around it and
      // 1 item, and `[3]`: 2 lists around it and 1 item.
      expect(stepsAsText('$form.rows', { rows })).toBe(10);
      expect(builtAsText('$form.rows', { rows })).toBe('1,2,3'.length);
    });

    it.each([
      ['an object', { a: 1 }],
      ['a date', new Date(0)],
      ['a function', () => 1],
    ])('counts 1 step and no text for %s, which is no list', (_case, value) => {
      expect(stepsAsText('$form.value', { value })).toBe(1);
      expect(builtAsText('$form.value', { value })).toBe(0);
    });

    it.each([
      ['a text', textOf(5000)],
      ['a number', 19.99],
      ['a boolean', true],
      ['null', null],
      ['undefined', undefined],
    ])('counts nothing for %s', (_case, value) => {
      expect(stepsAsText('$form.value', { value })).toBe(0);
      expect(builtAsText('$form.value', { value })).toBe(0);
    });

    it('adds the count of the text to the count of the evaluation', () => {
      const rows = [1, 2, 3];
      const text = '$form.rows.map(row => row)';

      expect(stepsAsText(text, { rows })).toBe(stepsOf(text, { rows }) + 3);
      expect(builtAsText(text, { rows })).toBe(builtOf(text, { rows }) + '1,2,3'.length);
    });
  });

  describe('the strict policy', () => {
    it('stops at the step limit before JavaScript writes a text that doubles with each item', () => {
      // The text has 268435455 commas, and JavaScript needs about 35 seconds to write it.
      const text = listThatDoubles(28);
      let thrown: unknown;
      try {
        compileAsText(text, 'strict')(scopeOf());
      } catch (error) {
        thrown = error;
      }

      expect(thrown).toBeInstanceOf(ExpressionRejectedError);
      const rejection = thrown as ExpressionRejectedError;
      expect(rejection.code).toBe(50);
      expect(rejection.issue).toEqual({
        code: 'EXPRESSION_TOO_MANY_STEPS',
        expression: text,
        message: expect.stringContaining('more than 1000000 steps'),
        failsIn: 'strict-policy',
      });
    });

    it('stops at the built size limit for a list whose text is too long', () => {
      const part = textOf(3_000_000);

      expect(
        textStoppedBy('$form.parts', { parts: [part, part, part, part] }, EXPRESSION_RUN_LIMITS),
      ).toBe('EXPRESSION_BUILDS_TOO_MUCH');
    });

    it('gives each evaluation its own count', () => {
      const evaluate = compileAsText('$form.rows', 'strict', { ...NO_LIMITS, maxSteps: 3 });

      expect(evaluate(scopeOf({ rows: [1, 2, 3] }))).toBe('1,2,3');
      expect(() => evaluate(scopeOf({ rows: [1, 2, 3, 4] }))).toThrow(ExpressionRejectedError);
      expect(evaluate(scopeOf({ rows: [1, 2, 3] }))).toBe('1,2,3');
    });

    it('counts a function of the expression that the conversion calls in the same evaluation', () => {
      // The object has no data of the host: the expression writes its conversion function.
      const text = '({ toString: () => $form.rows.map(row => row).length })';

      expect(compileAsText(text, 'strict')(scopeOf({ rows: [1, 2, 3] }))).toBe('3');
      expect(stepsAsText(text, { rows: [1, 2, 3] })).toBeGreaterThan(stepsOf(text) + 1);
    });
  });

  describe('the warn policy', () => {
    it('prints one warning and writes the text', () => {
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
      const text = listThatDoubles(16);
      const evaluate = compileAsText(text, 'warn');

      expect(evaluate(scopeOf())).toHaveLength(65_535);
      expect(evaluate(scopeOf())).toHaveLength(65_535);

      expect(warn).toHaveBeenCalledTimes(1);
      expect(warn.mock.calls[0][0]).toContain(`Expression "${text}"`);
      expect(warn.mock.calls[0][0]).toContain('more than 1000000 steps');
    });

    it('prints no warning for a text within the limits', () => {
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
      const evaluate = compileAsText('$form.rows', 'warn', { maxSteps: 3, maxBuiltSize: 5 });

      expect(evaluate(scopeOf({ rows: [1, 2, 3] }))).toBe('1,2,3');
      expect(warn).not.toHaveBeenCalled();
    });

    it.each([
      ['a list', [1, 2, 3], '1,2,3'],
      ['an object', { a: 1 }, '[object Object]'],
    ])(
      'writes the text of %s after the one warning, with no second warning',
      (_case, value, expected) => {
        const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
        const evaluate = compileAsText('$form.value', 'warn', { maxSteps: 0, maxBuiltSize: 0 });

        expect(evaluate(scopeOf({ value }))).toBe(expected);
        expect(evaluate(scopeOf({ value }))).toBe(expected);
        expect(warn).toHaveBeenCalledTimes(1);
      },
    );

    it('converts an item of a list result one time after the one warning', () => {
      vi.spyOn(console, 'warn').mockImplementation(() => undefined);
      let conversions = 0;
      const item = {
        toString: () => {
          conversions += 1;
          return 'x';
        },
      };
      const evaluate = compileAsText('$form.items', 'warn', { maxSteps: 0, maxBuiltSize: 0 });

      // The count measures the list before the conversion of the result, and prints the warning.
      expect(evaluate(scopeOf({ items: [item] }))).toBe('x');
      expect(conversions).toBe(2);
      // After the warning there is no count, so no measure.
      expect(evaluate(scopeOf({ items: [item] }))).toBe('x');
      expect(conversions).toBe(3);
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

describe('compileAcceptedExpressionAsText', () => {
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
        runLimits.compileAcceptedExpressionAsText(parse(normalizeArrayIndexes(text)), text, policy),
    };
  };

  // Four texts of 3000000 characters: the text of the list is over the limit of the built size.
  const part = textOf(3_000_000);
  const scope = { $form: { parts: [part, part, part, part] } };
  const lengthOfText = 12_000_003;

  it('stops an evaluation over a limit with the strict policy', async () => {
    const { compileAccepted } = await loadAgain();

    expect(() => compileAccepted('$form.parts', 'strict')(scope)).toThrow(
      '[EXPRESSION_BUILDS_TOO_MUCH]',
    );
  });

  it('prints one warning with the warn policy in dev mode', async () => {
    const { compileAccepted, enableDevMode } = await loadAgain();
    enableDevMode();
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const evaluate = compileAccepted('$form.parts', 'warn');

    expect(evaluate(scope)).toHaveLength(lengthOfText);
    expect(evaluate(scope)).toHaveLength(lengthOfText);
    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn.mock.calls[0][0]).toContain('more than 10000000 characters');
  });

  it('compiles no limit with the warn policy outside dev mode', async () => {
    const { compileAccepted, enableDevMode } = await loadAgain();
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const evaluate = compileAccepted('$form.parts', 'warn');
    // Dev mode that starts after the compile does not change the compiled expression.
    enableDevMode();

    expect(evaluate(scope)).toHaveLength(lengthOfText);
    expect(warn).not.toHaveBeenCalled();
  });

  it.each([
    ['a number', 5, '5'],
    ['null', null, ''],
    ['undefined', undefined, ''],
    ['an object', { a: 1 }, '[object Object]'],
  ])('writes the text of %s with the warn policy outside dev mode', async (_case, value, text) => {
    const { compileAccepted } = await loadAgain();

    expect(compileAccepted('$form.value', 'warn')({ $form: { value } })).toBe(text);
  });
});
