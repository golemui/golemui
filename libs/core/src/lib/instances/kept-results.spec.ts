import { describe, expect, it } from 'vitest';
import { type CompiledExpression } from '../compile/compiled-form';
import { type FormWidget } from '../form-widget';
import { forgetKeptResults, keepResult, keptResultOf, NO_KEPT_RESULT } from './kept-results';

/**
 * The results that the form keeps for a widget instance: which computation gets a kept result,
 * which object a widget gets for a new result, and what forgets a result.
 *
 * Run: npx vitest run --config libs/core/vite.config.ts src/lib/instances/kept-results.spec.ts
 */

/** A new `source` of a widget instance. The results are kept for this object. */
const makeSource = (): FormWidget<string> =>
  ({ uid: 'list', kind: 'display', type: 'list' }) as FormWidget<string>;

/** A new compiled expression. The results are kept for this object, and no test evaluates it. */
const makeExpression = (): CompiledExpression => ({
  source: '$meta.rows[$index]',
  evaluate: () => undefined,
});

const READS = ['$meta', '$index'];

describe('the kept results of a widget instance', () => {
  describe('keptResultOf', () => {
    it('gives the kept object while each value that the expression reads is the same', () => {
      const source = makeSource();
      const expression = makeExpression();
      const meta = { rows: ['a'] };
      const result = ['a'];
      keepResult(source, expression, READS, { $meta: meta, $index: 0 }, 'en-US', 0, 0, result);

      // `$form` is no name of the reads, so its value does not count.
      const scope = { $meta: meta, $index: 0, $form: { search: 'x' } };

      expect(keptResultOf(source, expression, READS, scope, 'en-US', 0, 0)).toBe(result);
    });

    it('gives a kept result that is undefined', () => {
      const source = makeSource();
      const expression = makeExpression();
      const scope = { $meta: {}, $index: 0 };
      keepResult(source, expression, READS, scope, 'en-US', 0, 0, undefined);

      expect(keptResultOf(source, expression, READS, scope, 'en-US', 0, 0)).toBeUndefined();
    });

    it('marks "no result" with a symbol, which no expression can give as its result', () => {
      expect(typeof NO_KEPT_RESULT).toBe('symbol');
    });

    it('gives no result for a source that has none', () => {
      const scope = { $meta: {}, $index: 0 };

      const kept = keptResultOf(makeSource(), makeExpression(), READS, scope, 'en-US', 0, 0);

      expect(kept).toBe(NO_KEPT_RESULT);
    });

    it('gives no result for another expression of the same source', () => {
      const source = makeSource();
      const scope = { $meta: {}, $index: 0 };
      keepResult(source, makeExpression(), READS, scope, 'en-US', 0, 0, ['a']);

      expect(keptResultOf(source, makeExpression(), READS, scope, 'en-US', 0, 0)).toBe(
        NO_KEPT_RESULT,
      );
    });

    it('gives no result for the same expression and another source', () => {
      const expression = makeExpression();
      const scope = { $meta: {}, $index: 0 };
      keepResult(makeSource(), expression, READS, scope, 'en-US', 0, 0, ['a']);

      expect(keptResultOf(makeSource(), expression, READS, scope, 'en-US', 0, 0)).toBe(
        NO_KEPT_RESULT,
      );
    });

    it('gives no result when the first value that the expression reads is another object', () => {
      const source = makeSource();
      const expression = makeExpression();
      keepResult(source, expression, READS, { $meta: { rows: ['a'] }, $index: 0 }, 'en-US', 0, 0, [
        'a',
      ]);

      const scope = { $meta: { rows: ['a'] }, $index: 0 };

      expect(keptResultOf(source, expression, READS, scope, 'en-US', 0, 0)).toBe(NO_KEPT_RESULT);
    });

    it('gives no result when the last value that the expression reads is another one', () => {
      const source = makeSource();
      const expression = makeExpression();
      const meta = { rows: ['a', 'b'] };
      keepResult(source, expression, READS, { $meta: meta, $index: 0 }, 'en-US', 0, 0, 'a');

      const scope = { $meta: meta, $index: 1 };

      expect(keptResultOf(source, expression, READS, scope, 'en-US', 0, 0)).toBe(NO_KEPT_RESULT);
    });

    it('gives no result in another language', () => {
      const source = makeSource();
      const expression = makeExpression();
      const scope = { $meta: {}, $index: 0 };
      keepResult(source, expression, READS, scope, 'en-US', 0, 0, ['a']);

      expect(keptResultOf(source, expression, READS, scope, 'es-ES', 0, 0)).toBe(NO_KEPT_RESULT);
    });

    it('gives no result for another count of SET_LANGUAGE actions', () => {
      const source = makeSource();
      const expression = makeExpression();
      const scope = { $meta: {}, $index: 0 };
      const result = ['a'];
      keepResult(source, expression, READS, scope, 'en-US', 1, 0, result);

      expect(keptResultOf(source, expression, READS, scope, 'en-US', 2, 0)).toBe(NO_KEPT_RESULT);
      expect(keptResultOf(source, expression, READS, scope, 'en-US', 0, 0)).toBe(NO_KEPT_RESULT);
      expect(keptResultOf(source, expression, READS, scope, 'en-US', 1, 0)).toBe(result);
    });

    it('does not take the count of SET_DATA actions for the count of SET_LANGUAGE actions', () => {
      const source = makeSource();
      const expression = makeExpression();
      const scope = { $meta: {}, $index: 0 };
      const result = ['a'];
      keepResult(source, expression, READS, scope, 'en-US', 1, 2, result);

      expect(keptResultOf(source, expression, READS, scope, 'en-US', 2, 1)).toBe(NO_KEPT_RESULT);
      expect(keptResultOf(source, expression, READS, scope, 'en-US', 1, 2)).toBe(result);
    });

    it('gives no result for another count of SET_DATA actions', () => {
      const source = makeSource();
      const expression = makeExpression();
      const scope = { $meta: {}, $index: 0 };
      const result = ['a'];
      keepResult(source, expression, READS, scope, 'en-US', 0, 1, result);

      expect(keptResultOf(source, expression, READS, scope, 'en-US', 0, 2)).toBe(NO_KEPT_RESULT);
      expect(keptResultOf(source, expression, READS, scope, 'en-US', 0, 0)).toBe(NO_KEPT_RESULT);
      expect(keptResultOf(source, expression, READS, scope, 'en-US', 0, 1)).toBe(result);
    });

    it('counts a value that is NaN again as the same value', () => {
      const source = makeSource();
      const expression = makeExpression();
      const meta = {};
      keepResult(
        source,
        expression,
        READS,
        { $meta: meta, $index: Number.NaN },
        'en-US',
        0,
        0,
        'a',
      );

      const scope = { $meta: meta, $index: Number.NaN };

      expect(keptResultOf(source, expression, READS, scope, 'en-US', 0, 0)).toBe('a');
    });
  });

  describe('keepResult', () => {
    it('returns the result of the first evaluation', () => {
      const result = ['a'];

      const given = keepResult(
        makeSource(),
        makeExpression(),
        READS,
        { $meta: {} },
        'en-US',
        0,
        0,
        result,
      );

      expect(given).toBe(result);
    });

    it('returns the kept object for a new result that is equal to it', () => {
      const source = makeSource();
      const expression = makeExpression();
      const first = [{ id: 1 }];
      keepResult(source, expression, READS, { $meta: {}, $index: 0 }, 'en-US', 0, 0, first);

      const given = keepResult(source, expression, READS, { $meta: {}, $index: 0 }, 'en-US', 0, 0, [
        { id: 1 },
      ]);

      expect(given).toBe(first);
    });

    it('returns the new object for a new result that is not equal to the kept one', () => {
      const source = makeSource();
      const expression = makeExpression();
      const scope = { $meta: {}, $index: 0 };
      keepResult(source, expression, READS, scope, 'en-US', 0, 0, [{ id: 1 }]);
      const second = [{ id: 2 }];

      const given = keepResult(source, expression, READS, scope, 'en-US', 0, 0, second);

      expect(given).toBe(second);
      expect(keptResultOf(source, expression, READS, scope, 'en-US', 0, 0)).toBe(second);
    });

    it('keeps the values and the language of the last evaluation', () => {
      const source = makeSource();
      const expression = makeExpression();
      const firstScope = { $meta: { rows: ['a'] }, $index: 0 };
      const lastScope = { $meta: { rows: ['a'] }, $index: 0 };
      const first = ['a'];
      keepResult(source, expression, READS, firstScope, 'en-US', 0, 0, first);

      keepResult(source, expression, READS, lastScope, 'es-ES', 0, 0, ['a']);

      expect(keptResultOf(source, expression, READS, lastScope, 'es-ES', 0, 0)).toBe(first);
      expect(keptResultOf(source, expression, READS, firstScope, 'es-ES', 0, 0)).toBe(
        NO_KEPT_RESULT,
      );
      expect(keptResultOf(source, expression, READS, lastScope, 'en-US', 0, 0)).toBe(
        NO_KEPT_RESULT,
      );
    });

    it('keeps the count of SET_LANGUAGE actions of the last evaluation', () => {
      const source = makeSource();
      const expression = makeExpression();
      const scope = { $meta: {}, $index: 0 };
      const first = ['a'];
      keepResult(source, expression, READS, scope, 'en-US', 1, 0, first);

      keepResult(source, expression, READS, scope, 'en-US', 2, 0, ['a']);

      expect(keptResultOf(source, expression, READS, scope, 'en-US', 2, 0)).toBe(first);
      expect(keptResultOf(source, expression, READS, scope, 'en-US', 1, 0)).toBe(NO_KEPT_RESULT);
    });

    it('keeps the count of SET_DATA actions of the last evaluation', () => {
      const source = makeSource();
      const expression = makeExpression();
      const scope = { $meta: {}, $index: 0 };
      const first = ['a'];
      keepResult(source, expression, READS, scope, 'en-US', 0, 1, first);

      keepResult(source, expression, READS, scope, 'en-US', 0, 2, ['a']);

      expect(keptResultOf(source, expression, READS, scope, 'en-US', 0, 2)).toBe(first);
      expect(keptResultOf(source, expression, READS, scope, 'en-US', 0, 1)).toBe(NO_KEPT_RESULT);
    });

    it('keeps one result for each expression of a source', () => {
      const source = makeSource();
      const rows = makeExpression();
      const rowsOfVip = makeExpression();
      const scope = { $meta: {}, $index: 0 };
      keepResult(source, rows, READS, scope, 'en-US', 0, 0, ['a']);
      keepResult(source, rowsOfVip, READS, scope, 'en-US', 0, 0, ['b']);
      keepResult(source, rows, READS, scope, 'en-US', 0, 0, ['c']);

      expect(keptResultOf(source, rows, READS, scope, 'en-US', 0, 0)).toEqual(['c']);
      expect(keptResultOf(source, rowsOfVip, READS, scope, 'en-US', 0, 0)).toEqual(['b']);
    });
  });

  describe('forgetKeptResults', () => {
    it('deletes every kept result of the source, and no result of another source', () => {
      const source = makeSource();
      const otherSource = makeSource();
      const rows = makeExpression();
      const rowsOfVip = makeExpression();
      const scope = { $meta: {}, $index: 0 };
      const resultOfOtherSource = ['c'];
      keepResult(source, rows, READS, scope, 'en-US', 0, 0, ['a']);
      keepResult(source, rowsOfVip, READS, scope, 'en-US', 0, 0, ['b']);
      keepResult(otherSource, rows, READS, scope, 'en-US', 0, 0, resultOfOtherSource);

      forgetKeptResults(source);

      expect(keptResultOf(source, rows, READS, scope, 'en-US', 0, 0)).toBe(NO_KEPT_RESULT);
      expect(keptResultOf(source, rowsOfVip, READS, scope, 'en-US', 0, 0)).toBe(NO_KEPT_RESULT);
      expect(keptResultOf(otherSource, rows, READS, scope, 'en-US', 0, 0)).toBe(
        resultOfOtherSource,
      );
    });
  });
});
