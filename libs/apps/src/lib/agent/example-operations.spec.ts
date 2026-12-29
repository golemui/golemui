import { describe, expect, it } from 'vitest';
import type { AppDocument } from '../format/app-document';
import type { AppWidget } from '../format/app-widget';
import type { AppPatchOperation } from '../operations/app-operation';
import { applyOperations } from '../operations/apply-operations';
import { EXAMPLE_APP, WIDGET_SET } from './describe-format.spec.utils';
import { operationsOf, textOfJson, widgetTypesOf } from './example-operations';

const NEW_APP: AppDocument = {
  formatVersion: 1,
  start: 'pages.home',
  pages: { home: { path: '/', body: [] } },
};
const { orders } = EXAMPLE_APP.pages;

function apply(operations: AppPatchOperation[]): unknown {
  const result = applyOperations(NEW_APP, operations, { catalog: WIDGET_SET });
  return result.ok ? result.value : result.issues;
}

describe('the operations of an example app', () => {
  it('make the example from a new app', () => {
    const operations = operationsOf(EXAMPLE_APP);

    expect(apply(operations)).toEqual(EXAMPLE_APP);
    expect(operations.map(({ op, path }) => `${op} ${path}`)).toEqual([
      'add /app',
      'add /sources',
      'add /handlers',
      'add /dialogs',
      'add /pages/orders',
      'replace /start',
      'remove /pages/home',
    ]);
  });

  it('keep the page `home` and the start of a new app when the example has them', () => {
    const example: AppDocument = {
      ...EXAMPLE_APP,
      start: 'pages.home',
      pages: { home: orders, second: { path: '/second', body: [] } },
    };
    const operations = operationsOf(example);

    expect(operations.slice(-2).map(({ op, path }) => `${op} ${path}`)).toEqual([
      'add /pages/home',
      'add /pages/second',
    ]);
    expect(apply(operations)).toEqual(example);
  });

  it('have no map that the example does not have', () => {
    const example: AppDocument = { formatVersion: 1, start: 'pages.a', pages: { a: orders } };

    expect(operationsOf(example).map(({ path }) => path)).toEqual([
      '/pages/a',
      '/start',
      '/pages/home',
    ]);
  });
});

describe('the widget types of an example', () => {
  it('are the ones of each page and of each dialog, also inside a layout', () => {
    expect(widgetTypesOf(EXAMPLE_APP)).toEqual(['line', 'stack', 'grid2', 'press', 'words']);
    expect(widgetTypesOf({ body: orders.body })).toEqual(['line', 'stack', 'grid2', 'press']);
  });

  it('have the ones in the row of a repeater', () => {
    const row: AppWidget = {
      kind: 'layout',
      type: 'stack',
      children: [{ kind: 'input', type: 'line', path: 'lines.items.name' }],
    };

    const repeater: AppWidget = {
      kind: 'input',
      type: 'repeater',
      path: 'lines',
      props: { template: row },
    };

    expect(widgetTypesOf({ body: [repeater] })).toEqual(['repeater', 'stack', 'line']);
  });
});

describe('the JSON text of an example', () => {
  it('stands on one line up to 200 characters', () => {
    const value = { text: 'x'.repeat(200 - '{"text":""}'.length) };

    expect(textOfJson(value)).toBe(JSON.stringify(value));
    expect(textOfJson({ text: `${value.text}x` })).toBe(`{\n"text":"${value.text}x"\n}`);
    expect(textOfJson({ text: `${value.text}x`, other: 1 }).split('\n')).toEqual([
      '{',
      `"text":"${value.text}x",`,
      '"other":1',
      '}',
    ]);
  });

  it('has a new line in a list, and leaves out a key with no value', () => {
    const long = 'x'.repeat(120);

    expect(textOfJson([long, { a: undefined, b: long, c: [] }])).toBe(
      `[\n"${long}",\n{"b":"${long}","c":[]}\n]`,
    );
    expect(textOfJson({ a: undefined, b: [long, long] })).toBe(
      `{\n"b":[\n"${long}",\n"${long}"\n]\n}`,
    );
  });

  it('has more lines for a long object in a list', () => {
    const long = 'x'.repeat(150);

    expect(textOfJson([{ a: long, b: long }])).toBe(`[\n{\n"a":"${long}",\n"b":"${long}"\n}\n]`);
  });

  it('is the value again', () => {
    expect(JSON.parse(textOfJson(EXAMPLE_APP))).toEqual(EXAMPLE_APP);
    expect(textOfJson('x'.repeat(300))).toBe(`"${'x'.repeat(300)}"`);
    expect(textOfJson(null)).toBe('null');
  });
});
