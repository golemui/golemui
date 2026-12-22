import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { RepeaterRow } from './row-text';
import { transformRepeaterItemWhenExpression } from './row-text';

/** The second row of a repeater with that path. */
function rowOf(repeaterPath: string): RepeaterRow {
  return { declaredItemPath: `${repeaterPath}.items`, itemPath: `${repeaterPath}.1`, index: 1 };
}

describe('transformRepeaterItemWhenExpression', () => {
  it('rewrites a path with a character that has a meaning in a regular expression', () => {
    expect(transformRepeaterItemWhenExpression('$form.a$b.items.qty > 1', [rowOf('a$b')])).toBe(
      '$form.a$b.1.qty > 1',
    );
  });

  describe('the patterns of the row paths', () => {
    let builtPatternCount: number;

    beforeEach(() => {
      builtPatternCount = 0;
      class CountedRegExp extends globalThis.RegExp {
        constructor(pattern: string | RegExp, flags?: string) {
          super(pattern, flags);
          builtPatternCount += 1;
        }
      }
      vi.stubGlobal('RegExp', CountedRegExp);
    });

    afterEach(() => {
      vi.unstubAllGlobals();
    });

    it('builds no pattern for a path that is longer than the expression', () => {
      // The engine throws for the pattern of such a path.
      const row = rowOf('a'.repeat(20_000_000));

      expect(transformRepeaterItemWhenExpression('$form.total > 1', [row])).toBe('$form.total > 1');
      expect(builtPatternCount).toBe(0);
    });

    it('rewrites an expression that is as long as the path', () => {
      expect(transformRepeaterItemWhenExpression('exact.items', [rowOf('exact')])).toBe('exact.1');
    });

    it('builds the pattern of each of two paths one time for many expressions', () => {
      const rows = [rowOf('kept'), rowOf('alsoKept')];

      for (let index = 0; index < 10; index += 1) {
        const expression = `$form.kept.items.qty > $form.alsoKept.items.qty + ${index}`;
        expect(transformRepeaterItemWhenExpression(expression, rows)).toBe(
          `$form.kept.1.qty > $form.alsoKept.1.qty + ${index}`,
        );
      }

      expect(builtPatternCount).toBe(2);
    });

    it('keeps the patterns of at most 1000 paths', () => {
      const rewriteRowOf = (repeaterPath: string) => {
        const expression = `$form.${repeaterPath}.items.qty > 1`;
        return transformRepeaterItemWhenExpression(expression, [rowOf(repeaterPath)]);
      };
      rewriteRowOf('first');
      for (let index = 0; index < 1000; index += 1) {
        rewriteRowOf(`other${index}`);
      }
      expect(builtPatternCount).toBe(1001);

      expect(rewriteRowOf('first')).toBe('$form.first.1.qty > 1');
      expect(builtPatternCount).toBe(1002);
    });
  });
});
