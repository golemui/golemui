import {
  compileExpression,
  parseAndCheckExpression,
  readsOfExpression,
} from '@golemui/core/expression-internals';
import { describe, expect, it } from 'vitest';
import { factsOfExpression, neverGivesBoolean, writtenValueOf } from './expression-tree';

/** Gives the tree of an expression that the strict check of a form accepts. */
function treeOf(expression: string) {
  const checked = parseAndCheckExpression(expression, 'strict');
  expect(checked.failure, expression).toBeUndefined();
  return checked.tree as NonNullable<typeof checked.tree>;
}

/** Gives the tree of an expression, also of one that the check of a form refuses. */
function anyTreeOf(expression: string) {
  const { tree } = parseAndCheckExpression(expression, 'warn');
  expect(tree, expression).toBeDefined();
  return tree as NonNullable<typeof tree>;
}

/** Gives each read as a text: the name, its keys, and the number of the args of a call. */
function readsOf(expression: string, tree = treeOf(expression)): string[] {
  return factsOfExpression(tree).reads.map((read) => {
    const keys = read.keys.map((key) => `[${JSON.stringify(key)}]`).join('');
    const call = read.callArgs === undefined ? '' : `(${read.callArgs.length})`;
    return `${read.name}${keys}${call}`;
  });
}

describe('factsOfExpression', () => {
  it.each([
    ['$form', ['$form']],
    ['$app.user.name', ['$app["user"]["name"]']],
    ["$app['user']?.name", ['$app["user"]["name"]']],
    ['$app.rows[0].id', ['$app["rows"][0]["id"]']],
    ['(($app).user).name', ['$app["user"]["name"]']],
    ['$form.a + $form.a', ['$form["a"]', '$form["a"]']],
    ['!$form.a && -$form.b', ['$form["a"]', '$form["b"]']],
    ['$form.a ? $app.b : $meta.c', ['$form["a"]', '$app["b"]', '$meta["c"]']],
    ['[$form.a, { b: $app.b, c: 1 }]', ['$form["a"]', '$app["b"]']],
    ['`${$form.a} and ${$app.b}`', ['$form["a"]', '$app["b"]']],
    ['typeof $form.a', ['$form["a"]']],
    ["$app?.['user'].name", ['$app["user"]["name"]']],
    ['{ [$app.key]: 1 }', ['$app["key"]']],
    ['name', ['name']],
  ])('gives the reads of %s with their keys', (expression, reads) => {
    expect(readsOf(expression)).toEqual(reads);
  });

  it('ends the keys of a read at the first key that the expression computes', () => {
    expect(readsOf('$app.rows[$index].id')).toEqual(['$app["rows"]', '$index']);
    expect(readsOf('$app[$form.key].a.b')).toEqual(['$app', '$form["key"]']);
    expect(readsOf('$app.a[$form.b[$item.c]]')).toEqual(['$app["a"]', '$form["b"]', '$item["c"]']);
  });

  it('gives the args of a call of the last key, and none for a call after a computed key', () => {
    expect(readsOf('$fn.sumOf($form.lines, 1)')).toEqual(['$fn["sumOf"](2)', '$form["lines"]']);
    expect(readsOf('$fn.today()')).toEqual(['$fn["today"](0)']);
    expect(readsOf('$fn?.today?.()')).toEqual(['$fn["today"](0)']);
    expect(readsOf('$log($form)')).toEqual(['$log(1)', '$form']);
    expect(readsOf('$fn[$form.name]')).toEqual(['$fn', '$form["name"]']);
    expect(readsOf('$fn.sumOf.length')).toEqual(['$fn["sumOf"]["length"]']);
    expect(readsOf('$fn.list[$form.key].includes(1)')).toEqual(['$fn["list"]', '$form["key"]']);
  });

  it('gives no read for the result of a call, and the reads of its args', () => {
    expect(readsOf('$fn.find($form.id).name.first')).toEqual(['$fn["find"](1)', '$form["id"]']);
    expect(readsOf('[1, 2].map((value) => value + $form.a)')).toEqual(['$form["a"]']);
  });

  it('gives no read for a parameter of an arrow function inside the function', () => {
    const expression = '$form.lines.filter((line, index) => line.qty > index).map(line => line.id)';

    expect(readsOf(expression)).toEqual(['$form["lines"]["filter"](1)']);
    expect(readsOf('(...rows) => rows.length')).toEqual([]);
    expect(readsOf('(line) => line.id + other')).toEqual(['other']);
  });

  it('gives a read for a name that is a parameter only in another function', () => {
    const expression = '$form.a.map((line) => line.id) + line.count';

    expect(readsOf(expression)).toEqual(['$form["a"]["map"](1)', 'line["count"]']);
  });

  it('gives a read for the names of a parameter that the engine does not bind', () => {
    // The strict check refuses such a parameter, so only a tree of the other policy has one.
    const expression = '$form.a.map(({ id }) => id)';

    expect(readsOf(expression, anyTreeOf(expression))).toEqual([
      '$form["a"]["map"](1)',
      'id',
      'id',
    ]);
  });

  it('gives no read for the value `undefined`', () => {
    // Before the ":" of a condition, the tree has the word as a name, as for a parameter.
    expect(readsOf('$form.a ? undefined : 1')).toEqual(['$form["a"]']);
    expect(readsOf('$form.a ? ($form.b ? undefined : 1) : 2')).toEqual([
      '$form["a"]',
      '$form["b"]',
    ]);
    expect(readsOf('$form.a ? $form.b === undefined : false')).toEqual([
      '$form["a"]',
      '$form["b"]',
    ]);
    expect(readsOf('undefined')).toEqual([]);
  });

  it('gives no read for a property name and for a plain key of an object', () => {
    expect(readsOf('{ name: $form.name, other: 1 }.name')).toEqual(['$form["name"]']);
  });

  it.each([
    ['()', 'it has parentheses with nothing between them'],
    ['$form.a + (())', 'it has parentheses with nothing between them'],
    ['$fn.sum(1,,2)', 'a call has an empty place between two commas'],
    ['$fn.sum(,1)', 'a call has an empty place between two commas'],
    ['$form.a[]', 'a read with brackets has no key'],
    ['$form.a[].b', 'a read with brackets has no key'],
  ])('gives the fault of %s, which the compiler of a form refuses', (expression, fault) => {
    expect(factsOfExpression(treeOf(expression)).compileFault).toBe(fault);
    expect(() => compileExpression(expression, 'strict')).toThrow();
  });

  it.each([
    '($form.a)',
    '$fn.today()',
    '[]',
    '[1, 2]',
    '$form.a[0]',
    // Only a call cannot have an empty place between two commas.
    '$form.a[1, , 2]',
    '{}',
    '(a) => a',
    '() => 1',
  ])('gives no fault for %s', (expression) => {
    expect(factsOfExpression(treeOf(expression)).compileFault).toBeUndefined();
    expect(() => compileExpression(expression, 'strict')).not.toThrow();
  });

  it.each([
    '$form.a;',
    '$form.a; $form.b;',
    '$form.a;;',
    ';',
    // At each depth, the part after the last ";" gives the value.
    '($form.a;)',
    '$form.a.map((line) => (line;))',
    '$fn.sum(1;)',
    '[$form.a;]',
    '$form.a ? (1;) : 2',
  ])('finds the ";" of %s with nothing after it', (expression) => {
    expect(factsOfExpression(treeOf(expression)).signWithNoPart).toBe(';');
  });

  it.each([
    "$form.vip ? 'VIP' :",
    "($form.vip ? 'VIP' :)",
    "$form.vip ? $form.name ? 'a' : 'b' :",
    "$form.a.map((line) => line.vip ? 'VIP' :)",
    "'Name: ' + ($form.vip ? 'VIP' : )",
  ])('finds the ":" of %s with nothing after it', (expression) => {
    expect(factsOfExpression(treeOf(expression)).signWithNoPart).toBe(':');
  });

  it.each([
    '$form.a',
    '$form.a; $form.b',
    '; $form.a',
    '$form.a;; $form.b',
    "'a;'",
    '$form.a // ;',
    // The parser of a form leaves out one comma at the end, so the value is the value before it.
    '$form.a, ',
    "$form.vip ? 'VIP' : ''",
    "$form.vip ? 'a:' : 'b:'",
    '({ a: $form.a, })',
  ])('finds no sign with nothing after it in %s', (expression) => {
    expect(factsOfExpression(treeOf(expression)).signWithNoPart).toBeUndefined();
  });
});

describe('neverGivesBoolean', () => {
  it.each([
    "'yes'",
    '1',
    'null',
    'undefined',
    '[1]',
    '{ a: 1 }',
    '() => true',
    '`a${$form.a}`',
    '$form.a + 1',
    '-$form.a',
    '$form.a * 2',
    '$form.a / 2',
    '$form.a % 2',
    '$form.a ** 2',
    '~$form.a',
    '$form.a & 1',
    '$form.a | 1',
    '$form.a ^ 1',
    '$form.a << 1',
    '$form.a >> 1',
    '$form.a >>> 1',
    'void $form.a',
    'typeof $form.a',
    "$form.a === 1; 'x'",
    "$form.a ? 'x' : 'y'",
    "'a' || 'b'",
    '1 ?? 2',
    "'a' && 2",
    '($form.a, 1)',
    // The result of a sequence with nothing after its last sign is `undefined`.
    '$form.a === 1;',
    '($form.a === 1;)',
    '$form.a;;',
    '$form.a, ,',
    ';',
    "(('yes'))",
    "$form.a ? undefined : 'x'",
    // With nothing after the ":", the value is `undefined`.
    "$form.a ? 'x' :",
  ])('says that %s never gives a boolean', (expression) => {
    expect(neverGivesBoolean(treeOf(expression))).toBe(true);
  });

  it.each([
    'true',
    'false',
    '$form.a',
    '$fn.today()',
    '!$form.a',
    '$form.a === 1',
    '$form.a > 1 && $form.b < 2',
    "$form.a in { a: 1 } || 'b'",
    '$form.a ? true : 1',
    '$form.a ? 1 : $form.b',
    '$form.a || 1',
    // The result is `false` when the first operand is `false`.
    "$form.a && 'b' && 2",
    '$form.a ?? 1',
    '(1, $form.a)',
    '; $form.a',
    // The parser leaves out one comma at the end.
    '$form.a,',
    "'x'; $form.a",
    '$form.a ? undefined : true',
    '$form.a ? true :',
  ])('says that %s can give a boolean', (expression) => {
    expect(neverGivesBoolean(treeOf(expression))).toBe(false);
  });
});

describe('writtenValueOf', () => {
  it.each([
    ["'a'", 'a'],
    ['1.5', 1.5],
    ['0', 0],
    ['-1', -1],
    ['-(2)', -2],
    ['true', true],
    ['null', null],
    ['[]', []],
    ["[1, ['a', null]]", [1, ['a', null]]],
    ['{}', {}],
    ["{ id: 1, 'the key': [true], 3: 'c' }", { id: 1, 'the key': [true], 3: 'c' }],
    ["(('a'))", 'a'],
    ['`a`', 'a'],
  ])('gives the value that %s writes out', (expression, value) => {
    expect(writtenValueOf(treeOf(expression))).toEqual({ value });
  });

  it.each([
    '$form.a',
    '1 + 1',
    "-'a'",
    '[1, $form.a]',
    '{ a: $form.a }',
    '{ a }',
    '{ [$form.a]: 1 }',
    'undefined',
    '[undefined]',
    '`a${1}`',
    '() => 1',
    '$fn.today()',
    // No JSON value holds the number that this text gives.
    '1e999',
  ])('gives nothing for %s', (expression) => {
    expect(writtenValueOf(treeOf(expression))).toBeUndefined();
  });

  it('gives an own key for a key with the name of a member of every object', () => {
    // The check of a form refuses some of these keys. The function reads the tree all the same.
    const written = writtenValueOf(anyTreeOf('{ constructor: 1, toString: 2 }'));

    expect(written).toEqual({ value: { constructor: 1, toString: 2 } });
    expect(Object.keys((written as { value: object }).value)).toEqual(['constructor', 'toString']);
  });

  it('gives nothing for an object with the key `__proto__`', () => {
    expect(writtenValueOf(anyTreeOf('{ __proto__: 1 }'))).toBeUndefined();
  });
});

/** Gives numbers from 0 up to 1, the same list for each run. */
function numbersOf(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state);
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
  };
}

/** Builds a random expression from the forms that a form definition can hold. */
function randomExpressions(count: number, seed: number): string[] {
  const nextNumber = numbersOf(seed);
  const pick = <Item>(items: readonly Item[]): Item =>
    items[Math.floor(nextNumber() * items.length)];
  const names = ['$form', '$app', '$fn', '$item', 'line', 'row', 'rest', 'other'];
  const keys = ['a', 'lines', 'map', 'length', 'id'];
  const literals = ['1', "'a'", 'true', 'null', 'undefined', '[]', '{}', '()'];
  const operators = ['+', '-', '===', '&&', '||', '??', '>', ','];
  const parameterLists = ['line', '(line)', '(line, row)', '(...rest)', '(line, ...rest)', '()'];
  const otherParameterLists = ['({ line })', '([row])', '(...rest, line)', '(line = other)'];

  const expressionOf = (depth: number): string => {
    if (depth <= 0) {
      return nextNumber() < 0.7 ? pick(names) : pick(literals);
    }
    const next = () => expressionOf(depth - 1);
    const forms: (() => string)[] = [
      () => `${next()}.${pick(keys)}`,
      () => `${next()}?.${pick(keys)}`,
      () => `${next()}[${next()}]`,
      () => `${next()}['${pick(keys)}']`,
      () => `${next()}[0]`,
      () => `${next()}[]`,
      () => `${next()}(${next()})`,
      () => `${next()}(${next()}, ${next()})`,
      () => `${next()}(${next()},, ${next()})`,
      () => `${next()}()`,
      () => `(${next()})`,
      () => `[${next()}, ${next()}]`,
      () => `{ ${pick(keys)}: ${next()}, ${pick(names)} }`,
      () => `${pick(parameterLists)} => ${next()}`,
      () => `${pick(otherParameterLists)} => ${next()}`,
      () => `${next()}.map(${pick(parameterLists)} => ${next()})`,
      () => `${next()} ${pick(operators)} ${next()}`,
      () => `${next()} ? ${next()} : ${next()}`,
      () => `!${next()}`,
      () => `\`a\${${next()}}\``,
      () => pick(names),
    ];
    return pick(forms)();
  };

  return Array.from({ length: count }, () => expressionOf(1 + Math.floor(nextNumber() * 4)));
}

describe('factsOfExpression, compared with the expression engine of a form', () => {
  const parsed = randomExpressions(6000, 7).flatMap((expression) => {
    const { failure, tree } = parseAndCheckExpression(expression, 'strict');
    return tree === undefined ? [] : [{ expression, tree, isAccepted: failure === undefined }];
  });
  const accepted = parsed.filter(({ isAccepted }) => isAccepted);

  it('builds enough random expressions that the strict check of a form accepts', () => {
    expect(accepted.length).toBeGreaterThan(1500);
  });

  it('gives exactly the names that the engine looks for in the scope', () => {
    // Also for a tree that the check refuses, such as one with a parameter that is not bound.
    const differences = parsed.flatMap(({ expression, tree }) => {
      const names = [...new Set(factsOfExpression(tree).reads.map((read) => read.name))];
      // The engine also looks for `undefined`, which no scope has.
      const namesOfEngine = readsOfExpression(tree).filter((name) => name !== 'undefined');
      const isEqual = JSON.stringify(names.sort()) === JSON.stringify([...namesOfEngine].sort());
      return isEqual ? [] : [{ expression, names, namesOfEngine }];
    });

    expect(differences).toEqual([]);
    expect(parsed.length).toBeGreaterThan(accepted.length + 500);
  });

  it('gives a fault exactly for an expression that the compiler of a form refuses', () => {
    let refusedCount = 0;
    const differences = accepted.flatMap(({ expression, tree }) => {
      const { compileFault } = factsOfExpression(tree);
      let isRefused = false;
      try {
        compileExpression(expression, 'strict');
      } catch {
        isRefused = true;
      }
      refusedCount += isRefused ? 1 : 0;
      return isRefused === (compileFault !== undefined) ? [] : [{ expression, compileFault }];
    });

    expect(differences).toEqual([]);
    expect(refusedCount).toBeGreaterThan(100);
  });
});
