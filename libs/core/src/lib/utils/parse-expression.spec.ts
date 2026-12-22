import { parse } from 'subscript/justin';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { parseExpression } from './parse-expression';

/** The first line of the error of a text that does not parse. */
function parseErrorOf(expression: string): string {
  try {
    parseExpression(expression);
  } catch (error) {
    return (error as Error).message.split('\n')[0];
  }
  throw new Error(`The text parses: ${expression}`);
}

describe('parseExpression', () => {
  it('reads a dot index as a bracket index', () => {
    expect(parseExpression('$form.teams.0.name')).toEqual(parseExpression('$form.teams[0].name'));
  });

  it.each([
    '$form.a ? 1 : 2',
    '$form.a ? $form.b ? 1 : 2 : 3',
    '$form.a ? 1 : $form.b ? 2 : 3',
    '$form.items.map((item) => item.a ? 1 : 2)',
    '[$form.a ? 1 : 2, { b: $form.b ? 3 : 4 }]',
    '$form.a ?? 1',
    '$form?.a?.[0]?.b',
    '`${$form.a ? 1 : 2}`',
  ])('parses the question marks of %s', (expression) => {
    expect(() => parseExpression(expression)).not.toThrow();
  });

  it.each([
    ['$form.a ? 1', 'Unexpected token at 1:9'],
    ['$form.a ?', 'Unexpected token at 1:9'],
    ['($form.a ? 1)', 'Unexpected token at 1:10'],
    ['$form.b > 1 ? $form.a ? 1 : 2', 'Unexpected token at 1:13'],
  ])('names the place of a question mark with no colon in %s', (expression, message) => {
    expect(parseErrorOf(expression)).toBe(message);
  });

  describe('the steps for a text that does not parse', () => {
    const parseStep = parse.step;
    let steps: number;

    beforeEach(() => {
      steps = 0;
      parse.step = (...operands) => {
        steps += 1;
        return parseStep(...operands);
      };
    });

    afterEach(() => {
      parse.step = parseStep;
    });

    // Each `?` with no colon doubled the steps, so 10 of them needed more than 5,000.
    it.each([
      'a=b?',
      'a=>b?',
      'a+=b?',
      'a??=b?',
      '(a)=>b?',
      '...b?',
      'a?b?',
      'a:b?',
      '$form.a=>b?',
    ])('grow with the number of repeats of %s, and not with a power of it', (part) => {
      const expression = part.repeat(10);

      expect(() => parseExpression(expression)).toThrow('Unexpected token');
      expect(steps).toBeLessThan(2 * expression.length);
    });
  });
});
