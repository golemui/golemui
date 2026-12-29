import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parse } from 'subscript/justin';
import { describe, expect, it } from 'vitest';
import {
  checkExpression,
  EXPRESSION_LIMITS,
  type ExpressionIssue,
  expressionLengthIssue,
  ExpressionRejectedError,
  expressionWarning,
  isI18nParamExpression,
  measureExpression,
} from './check-expression';

const MOCKS_DIRECTORY = join(__dirname, '../../../../../apps/apps-shared/src/lib/mocks');

type MockExpression = { source: string; expression: string };

const rejectedEveryPolicy = (issues: ExpressionIssue[]): boolean =>
  issues.some((issue) => issue.code === 'EXPRESSION_REJECTED' && issue.failsIn === 'every-policy');

describe('checkExpression', () => {
  describe('code execution paths', () => {
    it.each([
      "(x => x).constructor('return 42')()",
      "''.toString.constructor('return 44')()",
      "(x => x)['constr' + 'uctor']('return 7')()",
      "((x => x)['constr' + 'uctor'])('return 7')()",
      "(x => x)?.['constr' + 'uctor']('return 7')()",
      "$log['constr' + 'uctor']('return 1')()",
      "[].map['constr' + 'uctor']('return 3')()",
      "(x => x)[['constructor']]('return 21')()",
      "(x => x).bind(0)['constr' + 'uctor']('return 25')()",
      "(0, (x => x)['constr' + 'uctor'])('return 8')()",
      "(true ? (x => x)['constr' + 'uctor'] : 0)('return 9')()",
      "((x => x)['constr' + 'uctor'] || 0)('return 10')()",
      "((x => x)['constr' + 'uctor'] ?? 0)('return 10')()",
      "[(x => x)['constr' + 'uctor']].at(0)('return 11')()",
      "(f => f('return 12')())((x => x)['constr' + 'uctor'])",
      "new Function('return 1')",
      'new.target',
      '(x => x).constructor`return 1`',
      '($fn => $fn.anything())(x => x)',
      'unknownName(1)',
    ])('rejects %s in every policy', (expression) => {
      const issues = checkExpression(expression);

      expect(rejectedEveryPolicy(issues)).toBe(true);
      expect(issues.every((issue) => issue.expression === expression)).toBe(true);
    });

    it('names the rejected callee in the message', () => {
      expect(checkExpression("$form.list['map'](x => x)")[0].message).toBe(
        'Rejected call: the callee is a computed member access (a[...]). Only $fn.<name>(...), $log(...) and the allowed methods can be called.',
      );
    });
  });

  describe('writes into the data', () => {
    it.each([
      '$form.a = 99',
      '$form.tags.push(9)',
      "$formX || ($form.injected = 'yes')",
      "$form.tags['pu' + 'sh'](10)",
      'delete $form.a',
      '$form.n++',
      '++$form.n',
      '$form.n--',
      '--$form.n',
      '$form.n += 1',
      '$form.n **= 2',
      '$form.a ??= 1',
      '$form.a ||= 1',
      '$form.a &&= 1',
      '$meta.touched = true',
      '$form.items.map(item => item.price = 0)',
      '$form.tags.sort()',
      '$form.tags.splice(0, 1)',
      '$item.tags.pop()',
      "$meta.cache.set('role', 'admin')",
      "$meta.tags.add('x')",
      "$meta.cache.delete('role')",
      '$meta.cache.clear()',
      "$meta.cache.getOrInsert('role', 'admin')",
      "$meta.cache?.getOrInsertComputed('role', key => key)",
      '$meta.start.setFullYear(2000)',
      '$meta.start.setUTCHours(0)',
      '$form.date?.setTime(0)',
    ])('rejects %s in every policy', (expression) => {
      expect(rejectedEveryPolicy(checkExpression(expression))).toBe(true);
    });

    it('names the value type and the $fn fix for a Map or Set write method', () => {
      expect(checkExpression('$meta.start.add(1)')[0].message).toBe(
        'The method "add" changes a Map or a Set in place, so it writes into the data. Expressions can only read. If the value is immutable, call the method in a $fn function.',
      );
    });

    it('accepts a host function with the name of a write method', () => {
      expect(checkExpression('$fn.add($form.a, 1) + $fn.set(2)')).toEqual([]);
    });
  });

  describe('names that reach a prototype', () => {
    it.each([
      ['$form.constructor', 'a property name'],
      ['$form?.prototype', 'a property name'],
      ["$form['__proto__']", 'a computed key'],
      ['$form[`constructor`]', 'a computed key'],
      ['({ __defineGetter__: 1 })', 'an object key'],
      ["({ '__lookupSetter__': 1 })", 'an object key'],
      ["({ ['__defineSetter__']: 1 })", 'an object key'],
      ['__lookupGetter__', 'an identifier'],
      ['({ __proto__ })', 'an identifier'],
      ['prototype => 1', 'an arrow parameter'],
      ['({ constructor }) => 1', 'an arrow parameter'],
    ])('rejects %s as %s', (expression, position) => {
      const issues = checkExpression(expression);

      expect(rejectedEveryPolicy(issues)).toBe(true);
      expect(issues.some((issue) => issue.message.endsWith(`allowed as ${position}.`))).toBe(true);
    });

    it.each(['$form.__typename === "x"', '$form.__meta?.id', '$form.constructorName'])(
      'accepts %s, because only the exact names are rejected',
      (expression) => {
        expect(checkExpression(expression)).toEqual([]);
      },
    );
  });

  describe('arrow parameters', () => {
    it.each(['$form', '$meta', '$errors', '$formIsInvalid', '$fn', '$item', '$index', '$log'])(
      'rejects a parameter named %s in every policy',
      (name) => {
        const issues = checkExpression(`$form.items.map(${name} => 1)`);

        expect(rejectedEveryPolicy(issues)).toBe(true);
        expect(issues[0].message).toContain(`"${name}"`);
      },
    );

    it('rejects a call in the place of the parameters with every policy', () => {
      expect(rejectedEveryPolicy(checkExpression('$form.items.map(a(b) => 1)'))).toBe(true);
    });
  });

  describe('issues that fail only with the strict policy', () => {
    it('rejects a method outside the allowed list', () => {
      const issues = checkExpression("$form.name.startsWith('A')");

      expect(issues).toHaveLength(1);
      expect(issues[0]).toMatchObject({ code: 'EXPRESSION_REJECTED', failsIn: 'strict-policy' });
      expect(issues[0].message).toContain('"startsWith"');
    });

    it('reports an expression over the length limit', () => {
      const expression = `$form.a === '${'x'.repeat(EXPRESSION_LIMITS.maxLength)}'`;

      expect(checkExpression(expression)).toEqual([
        {
          code: 'EXPRESSION_TOO_LARGE',
          expression,
          message: `The expression has ${expression.length} characters. The limit is ${EXPRESSION_LIMITS.maxLength}.`,
          failsIn: 'strict-policy',
        },
      ]);
    });

    it('reports an expression over the node limit', () => {
      const expression = `[${'1,'.repeat(EXPRESSION_LIMITS.maxNodes)}1]`;
      const issues = checkExpression(expression);

      expect(issues).toHaveLength(1);
      expect(issues[0]).toMatchObject({ code: 'EXPRESSION_TOO_LARGE', failsIn: 'strict-policy' });
      expect(issues[0].message).toContain('AST nodes');
    });

    it('reports an expression over the depth limit', () => {
      const expression = `${'!'.repeat(EXPRESSION_LIMITS.maxDepth)}$form.a`;
      const issues = checkExpression(expression);

      expect(issues).toHaveLength(1);
      expect(issues[0]).toMatchObject({ code: 'EXPRESSION_TOO_LARGE', failsIn: 'strict-policy' });
      expect(issues[0].message).toContain('AST depth');
    });

    it('still finds code execution paths in an expression over the limits', () => {
      const expression = `${'!'.repeat(EXPRESSION_LIMITS.maxDepth)}(x => x).constructor('')`;

      expect(rejectedEveryPolicy(checkExpression(expression))).toBe(true);
    });

    it.each([
      ['a destructured object parameter', '$form.items.map(({ price }) => price)'],
      ['a destructured list parameter', '$form.pairs.map(([first]) => first)'],
      ['a destructured list parameter without parentheses', '$form.pairs.map([first] => first)'],
      ['a parameter with a default value', '$form.items.map((item = 1) => item)'],
      ['a rest parameter that is not a plain name', '$form.items.map((...[first]) => first)'],
      ['a rest parameter that is not the last parameter', '$form.items.map((...all, last) => all)'],
      ['a destructured second parameter', '$form.items.reduce((sum, { price }) => sum + price, 0)'],
    ])('reports %s, which is not bound when the expression runs', (_kind, expression) => {
      const issues = checkExpression(expression);

      expect(issues).toHaveLength(1);
      expect(issues[0]).toMatchObject({ code: 'EXPRESSION_REJECTED', failsIn: 'strict-policy' });
      expect(issues[0].message).toContain('are not bound when the expression runs');
    });

    it.each([
      '$form.items.map(item => item)',
      '$form.items.map((item) => item)',
      '$form.items.map((item, index) => index)',
      '$form.items.map((item, ...rest) => rest)',
      '$form.items.map((...all) => all)',
      '$form.items.map(() => 1)',
    ])('accepts the parameters of %s', (expression) => {
      expect(checkExpression(expression)).toEqual([]);
    });

    it('reports a destructured parameter with an unknown $ name only as a parameter that is not bound', () => {
      const issues = checkExpression('$form.items.map(({ $route }) => $route)');

      expect(issues).toHaveLength(1);
      expect(issues[0].failsIn).toBe('strict-policy');
    });

    it('reports a spread in call arguments', () => {
      const issues = checkExpression('$fn.total(1, ...$form.values)');

      expect(issues).toHaveLength(1);
      expect(issues[0]).toMatchObject({ code: 'EXPRESSION_REJECTED', failsIn: 'strict-policy' });
      expect(issues[0].message).toContain('A spread in call arguments passes one array');
      // A spread in a list literal copies the items, also when the list is an argument.
      expect(checkExpression('$fn.total([...$form.values])')).toEqual([]);
    });

    it('reports an arrow function body in braces', () => {
      const issues = checkExpression('$form.items.map(item => { id: item.id })');

      expect(issues).toHaveLength(1);
      expect(issues[0]).toMatchObject({ code: 'EXPRESSION_REJECTED', failsIn: 'strict-policy' });
      expect(issues[0].message).toContain('is a block, so the function returns undefined');
      expect(checkExpression('$form.items.map(item => ({ id: item.id }))')).toEqual([]);
    });

    describe('a read of $errors that goes from one part of a path to the next', () => {
      it('has the read of the whole path in the message', () => {
        expect(checkExpression('!!$errors.address?.street')).toEqual([
          {
            code: 'EXPRESSION_REJECTED',
            expression: '!!$errors.address?.street',
            message: `$errors has one key for each input, its whole path, so this read finds no message. Write "$errors['address.street']".`,
            failsIn: 'strict-policy',
          },
        ]);
      });

      it.each([
        ['$errors.address.street', "$errors['address.street']"],
        ['$errors?.address?.street', "$errors['address.street']"],
        ["$errors['address']['street']", "$errors['address.street']"],
        ["$errors?.['address']?.['street']", "$errors['address.street']"],
        ['($errors.address).street', "$errors['address.street']"],
        ['$errors.a.b.c.d', "$errors['a.b.c.d']"],
        ['$errors.users.0.name', "$errors['users.0.name']"],
        ["$errors.users?.['0']?.name", "$errors['users.0.name']"],
        ["$errors['users.0'].name", "$errors['users.0.name']"],
        ['$errors.users?.[$index]?.name', "$errors['users.' + $index + '.name']"],
        ['$errors.users[($index)].name', "$errors['users.' + $index + '.name']"],
        ['$errors.users[$index + 1].name', "$errors['users.' + (...) + '.name']"],
        ['$errors[$item].name', "$errors[$item + '.name']"],
        ['$errors.teams[$item][$index].name', "$errors['teams.' + $item + '.' + $index + '.name']"],
        // The end of the read is the part that a list of messages has.
        ['$errors.address.street.length > 0', "$errors['address.street']"],
        ["$errors.address.street.join(', ')", "$errors['address.street']"],
        ['$errors.address.street.0', "$errors['address.street']"],
        ['$errors.address.street[0].length', "$errors['address.street']"],
        ["$errors.users[0].name.join(', ')", "$errors['users.0.name']"],
        // A list has a method `values` and a text has a method `link`, but no call follows.
        ['$errors.values.link', "$errors['values.link']"],
        ['$errors.order?.values', "$errors['order.values']"],
        ['$errors.order.values.total', "$errors['order.values.total']"],
        ['$errors.order.values.trim()', "$errors['order.values']"],
        ['$errors.order.values.map(message => message.length)', "$errors['order.values']"],
        ['$errors.profile.link', "$errors['profile.link']"],
        // The last part is the name of an input, not the place of a row index.
        ['$errors.order.items', "$errors['order.items']"],
        ['$errors.socials?.[$index]?.link', "$errors['socials.' + $index + '.link']"],
        ['$errors.box.length.unit', "$errors['box.length.unit']"],
        // The method that a call has at the end is not a part of the path.
        ["$errors.address.street?.join(', ')", "$errors['address.street']"],
        ["($errors.address.street.join)(', ')", "$errors['address.street']"],
        ['$form.a ? $errors.address.street : 1', "$errors['address.street']"],
        ['`${$errors.address.street}`', "$errors['address.street']"],
      ])('reports %s one time, and suggests %s', (expression, suggestion) => {
        const issues = checkExpression(expression);

        expect(issues).toHaveLength(1);
        expect(issues[0]).toMatchObject({ code: 'EXPRESSION_REJECTED', failsIn: 'strict-policy' });
        expect(issues[0].message).toContain(`Write "${suggestion}".`);
      });

      it('suggests the path of a row condition and the path of a {{ }} text for a path with items', () => {
        const issues = checkExpression('$errors.users.items.name');

        expect(issues).toHaveLength(1);
        expect(issues[0].message).toContain(
          `Write "$errors['users.items.name']", or "$errors['users.' + $index + '.name']" in a {{ }} text.`,
        );
      });

      // A `{{ }}` text has only the index of the innermost row.
      it('suggests only the path of a row condition for a path with two items', () => {
        const issues = checkExpression('$errors.teams.items.devs.items.name');

        expect(issues).toHaveLength(1);
        expect(issues[0].message).toContain(`Write "$errors['teams.items.devs.items.name']".`);
      });

      it.each([
        [`$errors.a["it's"].b`, String.raw`$errors['a.it\'s.b']`],
        [String.raw`$errors.a['c:\\d'].b`, String.raw`$errors['a.c:\\d.b']`],
        [`$errors['say "yes"'].b`, `$errors['say "yes".b']`],
        ["$errors['two\nlines'].b", "$errors['two\nlines.b']"],
      ])('suggests for %s an expression that parses, as a JSON text', (expression, suggestion) => {
        const [{ message }] = checkExpression(expression);

        expect(message).toContain(` Write ${JSON.stringify(suggestion)}.`);
        expect(checkExpression(suggestion)).toEqual([]);
      });

      it('reports each read of an expression, and the same read one time', () => {
        const messages = checkExpression(
          '$errors.a.b?.length > 0 ? $errors.a.b?.[0] : $errors.c.d',
        ).map(({ message }) => message);

        expect(messages).toHaveLength(2);
        expect(messages[0]).toContain("$errors['a.b']");
        expect(messages[1]).toContain("$errors['c.d']");
      });

      it('gives no suggestion for a property access without a property name', () => {
        expect(checkExpression('$errors.cafe .0.name').map(({ message }) => message)).toEqual([
          'A property access without a property name is not supported.',
        ]);
      });

      it.each([
        '$errors',
        '$errors.email',
        "$errors['address.street']",
        "$errors['users.' + $index + '.name']",
        '$errors[`users.${$index}.name`]',
        '$errors[$item.path]',
        '$errors.email.length > 1',
        '$errors.email?.0',
        '$errors.email?.[$index]',
        '$errors.email[0].length',
        '$errors.email[0].toUpperCase()',
        '$errors.email.length.toFixed(1)',
        "$errors['address.street']?.join(', ')",
        "$errors['address.street'].map(message => message.length)",
        "$errors.email.at(0) === 'required'",
        "$errors.email?.at(0)?.includes('required')",
        // Other values have nested reads.
        '$form.address.street',
        '$form.$errors.address.street',
        '$meta.errors.address.street',
      ])('accepts %s', (expression) => {
        expect(checkExpression(expression)).toEqual([]);
      });

      it('reports a read with many parts one time', () => {
        const issues = checkExpression(`$errors${'.part'.repeat(1_000)}`);

        expect(issues.filter(({ code }) => code === 'EXPRESSION_REJECTED')).toHaveLength(1);
      });
    });
  });

  it('reports a parse error', () => {
    expect(checkExpression('$form.a +')).toEqual([
      {
        code: 'EXPRESSION_PARSE_ERROR',
        expression: '$form.a +',
        message: 'The expression does not parse: Unexpected token at 1:9',
        failsIn: 'every-policy',
      },
    ]);
  });

  describe('accepted expressions', () => {
    it.each([
      '$fn.double(2)',
      '$fn?.double(2)',
      '$fn.double?.(2)',
      '$log($form.a)',
      '$form.items.map(x => x.price)',
      '$form.items.reduce((sum, item) => sum + item.price, 0)',
      '$form.items.filter(i => i.on).find(i => i.id === 2)?.name',
      '$form.tags.some(t => t === 1) && $form.tags.every(t => t > 0)',
      "$form.tags.includes('a') || $form.tags.indexOf('b') !== -1",
      "$form.tags.join(', ')",
      '$form.tags.slice(1).at(-1)',
      "$form.name.trim().toLowerCase() === 'ada'",
      '$form.name?.toUpperCase()',
      '$form.total.toFixed(2)',
      '$form.user?.name',
      "$form.a ? 'yes' : 'no'",
      '$form.a ?? 0',
      '$form.a >= 18 && $form.a < 65',
      '$form.a * 1.15 - 2 / 3 % 4 + 2 ** 3',
      '+$form.a',
      '~$form.a',
      'void $form.a',
      '$form.teams.1.developers?.0?.firstName',
      '$item.price * $index',
      "$errors['user.name']?.length > 0",
      '!$formIsInvalid',
      "typeof $form.a === 'string'",
      "'key' in $form",
      '`Total: ${$form.total}`',
      '[...$form.a, ...$form.b].length',
      '({ a: 1, [$form.key]: 2, ...$meta }).a',
      '$form.a === 1;',
    ])('accepts %s', (expression) => {
      expect(checkExpression(expression)).toEqual([]);
    });

    it.each(['$route.id', '$route.id === 1', '$route', '$form.items.map($route => $route.id)'])(
      'accepts %s, because the check does not know the name $route',
      (expression) => {
        expect(checkExpression(expression)).toEqual([]);
      },
    );

    it('rejects a call of the name $route with every policy', () => {
      // Only $log is called by name, so an unknown root is allowed as a value but not as a callee.
      expect(rejectedEveryPolicy(checkExpression('$route(1)'))).toBe(true);
      expect(checkExpression('$route.id')).toEqual([]);
    });
  });
});

describe('ExpressionRejectedError', () => {
  it('has the name of its class, the code 50, the issue and a message with the expression', () => {
    const issue: ExpressionIssue = {
      code: 'EXPRESSION_REJECTED',
      expression: '$form.a',
      message: 'Rejected.',
      failsIn: 'every-policy',
    };

    const error = new ExpressionRejectedError(issue);

    expect(error.name).toBe('ExpressionRejectedError');
    expect(error.code).toBe(50);
    expect(error.issue).toBe(issue);
    expect(error.message).toBe('Rejected expression "$form.a": [EXPRESSION_REJECTED] Rejected.');
  });
});

describe('expressionWarning', () => {
  it('writes the messages of the issues with one space between them', () => {
    const first: ExpressionIssue = {
      code: 'EXPRESSION_TOO_LARGE',
      expression: '$form.a',
      message: 'First.',
      failsIn: 'strict-policy',
    };
    const second: ExpressionIssue = { ...first, message: 'Second.' };

    expect(expressionWarning('$form.a', [first, second])).toBe(
      `[GolemUI] Expression "$form.a" fails with expressionPolicy 'strict': First. Second.`,
    );
  });
});

describe('expressionLengthIssue', () => {
  it('returns no issue for a text of the maximum length', () => {
    expect(expressionLengthIssue(' '.repeat(EXPRESSION_LIMITS.maxLength))).toBeUndefined();
  });

  it('returns the issue of the check for a longer text', () => {
    const expression = `$form.a === '${'x'.repeat(EXPRESSION_LIMITS.maxLength)}'`;

    expect(expressionLengthIssue(expression)).toEqual(checkExpression(expression)[0]);
  });

  it('returns the issue for a longer text that does not parse', () => {
    const expression = `$form.a +${' '.repeat(EXPRESSION_LIMITS.maxLength)}`;

    expect(expressionLengthIssue(expression)).toMatchObject({
      code: 'EXPRESSION_TOO_LARGE',
      expression,
      failsIn: 'strict-policy',
    });
  });
});

describe('isI18nParamExpression', () => {
  it('treats a value that starts with a $log call as an expression', () => {
    expect(isI18nParamExpression('$log($form.total)')).toBe(true);
  });

  it('keeps a text that starts with $log and is not a call as a literal', () => {
    expect(isI18nParamExpression('$logo')).toBe(false);
  });

  it('reads a configured name only when the list has it', () => {
    expect(isI18nParamExpression('$sources.customer.data.name')).toBe(false);
    expect(isI18nParamExpression('$sources.customer.data.name', ['sources'])).toBe(true);
  });

  it.each(['$app', '$app.lastSaved', '$app?.lastSaved', "$app['lastSaved']", '$app ?? 0'])(
    'reads %s as an expression when the list has app',
    (value) => {
      expect(isI18nParamExpression(value, ['app'])).toBe(true);
    },
  );

  it.each(['$apple', '$app_name', '$app2', '$app$', '$5.00'])(
    'leaves %s as a text when the list has only app',
    (value) => {
      expect(isI18nParamExpression(value, ['app'])).toBe(false);
    },
  );

  it.each(['$appé', '$appÑame'])(
    'leaves %s as a text when the list has only app, because the parser reads a longer name',
    (value) => {
      expect(isI18nParamExpression(value, ['app'])).toBe(false);
    },
  );

  it.each(['$app×2', '$app÷2'])(
    'reads %s as an expression when the list has app, because the parser ends a name at a multiplication sign or a division sign',
    (value) => {
      expect(isI18nParamExpression(value, ['app'])).toBe(true);
    },
  );

  // The first and the last character of each range of name characters.
  it.each(['$app0', '$app9', '$appA', '$appZ', '$appa', '$appz', '$appÀ'])(
    'leaves %s as a text when the list has only app, because the next character continues the name',
    (value) => {
      expect(isI18nParamExpression(value, ['app'])).toBe(false);
    },
  );

  // The characters next to the ranges of name characters.
  it.each(['$app/2', '$app@x', '$app[0]', '$app`x`', '$app{', '$app¿'])(
    'reads %s as an expression when the list has app, because the next character ends the name',
    (value) => {
      expect(isI18nParamExpression(value, ['app'])).toBe(true);
    },
  );

  it('reads a param that starts with the longer one of two configured names', () => {
    expect(isI18nParamExpression('$apple.color', ['app', 'apple'])).toBe(true);
    expect(isI18nParamExpression('$apple.color', ['apple', 'app'])).toBe(true);
    expect(isI18nParamExpression('$app.color', ['apple', 'app'])).toBe(true);
    expect(isI18nParamExpression('$apples', ['app', 'apple'])).toBe(false);
  });

  // The three letters below code 192 that are outside a to z. The parser does not read them as a
  // part of a name, so the name ends before them, and the rest of the text does not parse.
  it.each([
    ['the feminine ordinal indicator', 170],
    ['the micro sign', 181],
    ['the masculine ordinal indicator', 186],
  ])(
    'reads a param as an expression when %s follows the name, because the parser ends the name there',
    (_label, code) => {
      expect(isI18nParamExpression(`$app${String.fromCharCode(code)}`, ['app'])).toBe(true);
    },
  );

  // Characters from code 192 on that are no letters. The parser reads each one as a part of a name.
  it.each([
    ['the euro sign', 0x20ac],
    ['the ellipsis character', 0x2026],
    ['the en dash', 0x2013],
    ['a curly quote', 0x201c],
  ])(
    'leaves a param as a text when %s follows the name, because the parser reads a longer name',
    (_label, code) => {
      expect(isI18nParamExpression(`$app${String.fromCharCode(code)}`, ['app'])).toBe(false);
    },
  );

  // This spec fails when the parser of a later version reads other characters as a part of a name.
  it('ends a configured name at the same characters as the expression parser', () => {
    // The tree of a text that is one name is the text itself.
    const parserReadsOneName = (text: string): boolean => {
      try {
        return parse(text) === text;
      } catch {
        return false;
      }
    };
    const codesWithAnotherResult: number[] = [];
    for (let code = 0; code <= 0xffff; code += 1) {
      const text = `$app${String.fromCharCode(code)}`;
      const isText = !isI18nParamExpression(text, ['app']);
      if (isText !== parserReadsOneName(text)) {
        codesWithAnotherResult.push(code);
      }
    }

    expect(codesWithAnotherResult).toEqual([]);
  });

  it.each(['app', 'xapp', '#app'])(
    'leaves %s as a text when the list has app, because the text does not start with $',
    (value) => {
      expect(isI18nParamExpression(value, ['app'])).toBe(false);
    },
  );

  it('keeps the test of the scope values of core', () => {
    // The test of a scope value of core reads only the start of the text.
    expect(isI18nParamExpression('$formatted', ['app'])).toBe(true);
    expect(isI18nParamExpression('$metadata', ['app'])).toBe(true);
    expect(isI18nParamExpression('$log(1)', ['app'])).toBe(true);
    expect(isI18nParamExpression('$logo', ['app'])).toBe(false);
  });
});

describe('repository mock expressions', () => {
  const jsonExpressions = readMockFiles('.form.json').flatMap(({ file, text }) =>
    collectJsonExpressions(JSON.parse(text), file),
  );

  it('finds the expression of each {{ }} of a text up to the first }} after it', () => {
    expect(slotsOf('a {{ ({ n: 1 }).n }} b {{ $form.x }}')).toEqual(['({ n: 1 }).n', '$form.x']);
    expect(slotsOf('{{ {a: {b: 1}} }}')).toEqual(['{a: {b: 1']);
    expect(slotsOf('a {{ b')).toEqual([]);
  });

  it('accepts every expression in the JSON mocks', () => {
    expect(jsonExpressions.length).toBeGreaterThan(0);
    // The invoice total is the most complex reduce in the mocks.
    expect(jsonExpressions.some(({ expression }) => expression.includes('.reduce('))).toBe(true);
    expect(issuesOf(jsonExpressions)).toEqual([]);
  });

  it('keeps each size limit at twice the largest mock expression or more', () => {
    const sizes = jsonExpressions.map(({ expression }) => measureExpression(expression));
    const maxLength = Math.max(...sizes.map((size) => size.length));
    const maxNodes = Math.max(...sizes.map((size) => size.nodes));
    const maxDepth = Math.max(...sizes.map((size) => size.depth));

    console.info(
      `[check-expression] largest of ${jsonExpressions.length} mock expressions: ${maxLength} characters, ${maxNodes} nodes, depth ${maxDepth}`,
    );
    expect(EXPRESSION_LIMITS.maxLength).toBeGreaterThanOrEqual(roundUp(2 * maxLength));
    expect(EXPRESSION_LIMITS.maxNodes).toBeGreaterThanOrEqual(roundUp(2 * maxNodes));
    expect(EXPRESSION_LIMITS.maxDepth).toBeGreaterThanOrEqual(roundUp(2 * maxDepth));
  });
});

function readMockFiles(extension: string): { file: string; text: string }[] {
  return readdirSync(MOCKS_DIRECTORY)
    .filter((file) => file.endsWith(extension))
    .map((file) => ({ file, text: readFileSync(join(MOCKS_DIRECTORY, file), 'utf8') }));
}

function issuesOf(expressions: MockExpression[]): (MockExpression & { issues: string[] })[] {
  return expressions
    .map((item) => ({ ...item, issues: checkExpression(item.expression).map((i) => i.message) }))
    .filter((item) => item.issues.length > 0);
}

// Rounds up to one significant digit: 334 -> 400, 94 -> 100, 32 -> 40.
function roundUp(value: number): number {
  const magnitude = 10 ** Math.floor(Math.log10(value));
  return Math.ceil(value / magnitude) * magnitude;
}

// A `{{ }}` ends at the first `}}` after it, as in the compile step of a text.
function slotsOf(text: string): string[] {
  const slots: string[] = [];
  let start = text.indexOf('{{');
  while (start !== -1) {
    const end = text.indexOf('}}', start);
    if (end === -1) {
      break;
    }
    slots.push(text.slice(start + 2, end).trim());
    start = text.indexOf('{{', end + 2);
  }
  return slots;
}

/** Every expression the runtime evaluates in a JSON form definition. */
function collectJsonExpressions(formDefinition: unknown, file: string): MockExpression[] {
  const found: MockExpression[] = [];
  const root = formDefinition as Record<string, unknown>;
  for (const [name, expression] of Object.entries(root['states'] ?? {})) {
    found.push({ source: `${file} states.${name}`, expression: expression as string });
  }

  const visitNode = (node: unknown, path: string): void => {
    if (typeof node === 'string') {
      for (const slot of slotsOf(node)) {
        found.push({ source: `${file} ${path}`, expression: slot });
      }
      return;
    }
    if (node === null || typeof node !== 'object') {
      return;
    }
    const object = node as Record<string, unknown>;
    if (typeof object['when'] === 'string') {
      found.push({ source: `${file} ${path}.when`, expression: object['when'] });
    }
    const params = object['params'];
    if (typeof object['key'] === 'string' && params !== null && typeof params === 'object') {
      for (const [name, value] of Object.entries(params)) {
        if (typeof value === 'string' && isI18nParamExpression(value)) {
          found.push({ source: `${file} ${path}.params.${name}`, expression: value });
        }
      }
    }
    for (const [key, value] of Object.entries(object)) {
      if (key !== 'when' && !(path === '' && key === 'states')) {
        visitNode(value, path === '' ? key : `${path}.${key}`);
      }
    }
  };
  visitNode(formDefinition, '');
  return found;
}
