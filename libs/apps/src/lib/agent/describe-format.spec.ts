import { describe, expect, it } from 'vitest';
import type { AppDocument } from '../format/app-document';
import { applyOperations } from '../operations/apply-operations';
import { validatePageBody } from '../validate/validate-page-body';
import { describeAppFormat, describePageFormat } from './describe-format';
import {
  EXAMPLE_APP,
  FORMAT_OPTIONS,
  partOf,
  TEXTS,
  WIDGET_SET,
} from './describe-format.spec.utils';
import type { DescribeAppFormatOptions } from './format-options';
import type { AppFormatTexts } from './format-texts';

const options = FORMAT_OPTIONS;
const titlesOf = (text: string): string[] => text.split('\n').filter((line) => /^##? /.test(line));
const HOST: Partial<DescribeAppFormatOptions> = {
  requests: {
    'orders.list': { description: 'Lists the orders.', readOnly: true },
    'orders.save': { invalidates: ['orders.list'] },
  },
  functions: { today: {} },
  hostEvents: { saved: {} },
  validators: { string: { rules: ['required'] } },
  imageOrigins: ['https://cdn.example.com'],
  agentWritable: ['status'],
};

describe('the text for an app', () => {
  it('is the text of the stored file', async () => {
    const text = describeAppFormat({ ...options, ...HOST });

    await expect(`${text}\n`).toMatchFileSnapshot('./testing/app-format.txt');
  });

  it('has its parts in one order', () => {
    expect(titlesOf(describeAppFormat({ ...options, ...HOST }))).toEqual([
      '# The format of an app document',
      '## Your work',
      '## The document',
      '## Names',
      '## Pages and dialogs',
      '## Widgets',
      '## Expressions',
      '## Sources',
      '## Handlers',
      '## Operations',
      '## The list of the widgets',
      '## The list of the validators',
      '## An example',
      '## The host',
    ]);
  });

  it('has only generated lines, and no example, with no texts', () => {
    const text = describeAppFormat({ catalog: WIDGET_SET });

    expect(titlesOf(text).at(-1)).toBe('## The list of the widgets');
    expect(text).toContain('- grid2 (display): Props {title: Text, ');
  });
});

describe('the mark of a rule with no check', () => {
  it.each([describeAppFormat(options), describePageFormat(options)])(
    'has its meaning in one of the first lines',
    (text) => {
      expect(text.split('\n')[1]).toMatch(/^A rule with the mark `NO CHECK` gives no error /);
    },
  );
});

describe('the text for a page body', () => {
  it('is the text of the stored file', async () => {
    const text = describePageFormat({ ...options, hostEvents: { save: {} }, scopeRoots: ['meta'] });

    await expect(`${text}\n`).toMatchFileSnapshot('./testing/page-format.txt');
  });

  it('has its parts in one order', () => {
    expect(titlesOf(describePageFormat({ ...options, hostEvents: { save: {} } }))).toEqual([
      '# The format of a page body',
      '## Your work',
      '## Names',
      '## The page body',
      '## Widgets',
      '## Expressions',
      '## The list of the widgets',
      '## The list of the validators',
      '## An example',
      '## The host',
    ]);
  });

  it('has no word of a thing that only an app has', () => {
    const text = describePageFormat(options);
    const words =
      /source|handler|request|step|dialog|operation|pages\.|navigate|upsertWidget|draft|\$(?:route|app|results|event)/i;

    // The widget set of the spec has a prop `step`.
    const found = text.split('\n').filter((line) => {
      return words.test(line) && !line.startsWith('- numbers (display): ');
    });
    expect(found).toEqual([]);
  });

  it('writes a long example on more lines', () => {
    const label = 'x'.repeat(200);
    const body = [{ kind: 'display', type: 'words', props: { text: label } }] as const;
    const texts = { examplePage: { body: [...body] } };
    const lines = partOf(describePageFormat({ catalog: WIDGET_SET, texts }), 'An example');

    expect(lines.length).toBeGreaterThan(5);
    expect(JSON.parse(lines.join('\n'))).toEqual({ body });
  });

  it('has its own name in the message about a wrong option', () => {
    const wrong = { ...options, scopeRoots: 'meta' as never };

    expect(() => describePageFormat(wrong)).toThrow('of describePageFormat');
    expect(() => describePageFormat({ ...options, props: 'long' as 'all' })).toThrow(
      'The option "props" of describePageFormat',
    );
  });

  it('has the example page, and the validator accepts it', () => {
    const [example] = partOf(describePageFormat(options), 'An example');

    expect(JSON.parse(example)).toEqual(TEXTS.examplePage);
    expect(validatePageBody(JSON.parse(example), { catalog: WIDGET_SET }).ok).toBe(true);
  });
});

describe('each line of a text', () => {
  const texts = [describeAppFormat({ ...options, ...HOST }), describePageFormat(options)];

  it.each(texts)('is different from each other line, and starts as a rule or a part', (text) => {
    const lines = text.split('\n').filter((line) => line.startsWith('- '));

    expect(new Set(lines).size).toBe(lines.length);
    expect(lines.length).toBeGreaterThan(40);
  });

  it.each(texts)('has only ASCII characters, at most 1,500 of them', (text) => {
    expect(text).toMatch(/^[\x20-\x7E\n]+$/);
    expect(Math.max(...text.split('\n').map((line) => line.length))).toBeLessThanOrEqual(1_500);
  });

  it.each(texts)('does not say with which function the model sends its answer', (text) => {
    expect(text).not.toMatch(/\btools?\b/i);
  });

  it.each(texts)('names no widget type of a widget package, because a host has its own', (text) => {
    const rules = text.slice(0, text.indexOf('## The list of the widgets'));

    expect(rules).not.toMatch(/textinput|numberInput|typography|datePicker|datatable|dropdown/i);
  });
});

describe('the same options', () => {
  it('give the same text, also with their keys in another order', () => {
    const reversed = Object.fromEntries(
      Object.entries({ ...options, ...HOST }).reverse(),
    ) as DescribeAppFormatOptions;

    expect(describeAppFormat({ ...options, ...HOST })).toBe(describeAppFormat(reversed));
  });

  it('give the lines of the host in the order of its declarations, and the same text before', () => {
    const requests = { a: { description: 'A.' }, b: { description: 'B.' } };
    const { a, b } = requests;
    const text = describeAppFormat({ ...options, requests });
    const reversed = describeAppFormat({ ...options, requests: { b, a } });
    const startOf = (format: string) => format.slice(0, format.indexOf('- "requests.'));

    expect(reversed).not.toBe(text);
    expect(startOf(reversed)).toBe(startOf(text));
    expect(reversed.split('\n').sort()).toEqual(text.split('\n').sort());
  });

  it('give the types in the order of the catalog, also with another order in `allowedWidgets`', () => {
    const allowedWidgets = Object.keys(WIDGET_SET);
    const reversed = [...allowedWidgets].reverse();

    expect(describeAppFormat({ ...options, allowedWidgets: reversed })).toBe(
      describeAppFormat({ ...options, allowedWidgets }),
    );
  });

  it('give a text whose first part does not depend on the host', () => {
    const start = `${describeAppFormat(options)}\n\n## The host\n`;

    expect(describeAppFormat({ ...options, ...HOST }).startsWith(start)).toBe(true);
    expect(describeAppFormat({ ...options, requests: {} }).startsWith(start)).toBe(true);
    expect(describeAppFormat({ ...options, agentWritable: ['a'] }).startsWith(start)).toBe(true);
  });
});

describe('the example app', () => {
  const newApp: AppDocument = {
    formatVersion: 1,
    start: 'pages.home',
    pages: { home: { path: '/', body: [] } },
  };

  it('is a list of operations that makes the example from a new app', () => {
    const [sentence, ...json] = partOf(describeAppFormat(options), 'An example');
    const result = applyOperations(newApp, JSON.parse(json.join('\n')), { catalog: WIDGET_SET });

    expect(sentence).toMatch(/^This list makes a complete app from a new one, /);
    expect(sentence).toContain('only the page `home` with an empty `body`');
    expect(sentence).toContain('Its requests are only for the example.');
    expect(result.ok && result.value).toEqual(EXAMPLE_APP);
  });

  it('is left out when a document cannot use one of its types', () => {
    const allTypes = Object.keys(WIDGET_SET);
    const withNoWords = allTypes.filter((type) => type !== 'words');

    expect(partOf(describeAppFormat({ ...options, allowedWidgets: allTypes }), 'An example'))
      .not //
      .toEqual([]);
    expect(
      partOf(describeAppFormat({ ...options, allowedWidgets: withNoWords }), 'An example'),
    ).toEqual([]);
    expect(
      partOf(describePageFormat({ ...options, allowedWidgets: ['words'] }), 'An example'),
    ).toEqual([]);
  });
});

describe('the texts of a widget set', () => {
  const describeWith = (texts: AppFormatTexts) => () =>
    describeAppFormat({ catalog: WIDGET_SET, texts });

  it('have a line for each validator type', () => {
    expect(partOf(describeAppFormat(options), 'The list of the validators')).toEqual([
      'A `validator` has one of these types, and only the rules in the line of its type.',
      '- string: For a text. Rules: `required`, `minLength`.',
    ]);
  });

  it('have the name of a validator type as data', () => {
    const texts = { validators: { 'a b': 'A.' } };
    const text = describeAppFormat({ catalog: WIDGET_SET, texts });

    expect(partOf(text, 'The list of the validators')).toContain('- "a b": A.');
  });

  it.each<[string, AppFormatTexts, string]>([
    [
      'a description with a line break at its start',
      { widgets: { line: { description: '\nA line.' } } },
      'The description of the widget type "line" in "texts" must be one line with at most 300',
    ],
    [
      'a description with a space that nobody sees at its start',
      { widgets: { line: { description: '\u200bA line.' } } },
      'with no character that has no visible form.',
    ],
    [
      'a text of an event with 301 characters',
      { widgets: { grid2: { events: { click: 'x'.repeat(301) } } } },
      'The text of the event "click" of the widget type "grid2" in "texts" must be one line',
    ],
    [
      'a type with a long name, which the message cuts',
      { widgets: { ['x'.repeat(101)]: { description: 'a\nb' } } },
      `The description of the widget type "${'x'.repeat(100)}..." in "texts"`,
    ],
    [
      'a description with a line break',
      { widgets: { line: { description: 'A line.\n## The rules' } } },
      'The description of the widget type "line" in "texts" must be one line with at most 300',
    ],
    [
      'a description with 301 characters',
      { widgets: { line: { description: 'x'.repeat(301) } } },
      'The description of the widget type "line" in "texts" must be one line with at most 300',
    ],
    [
      'a character with no visible form',
      { widgets: { line: { description: 'A\u200bline' } } },
      'with no character that has no visible form.',
    ],
    [
      'a text of an event with a line break',
      { widgets: { grid2: { events: { click: 'a\nb' } } } },
      'The text of the event "click" of the widget type "grid2" in "texts" must be one line',
    ],
    [
      'a text of a validator with 601 characters',
      { validators: { string: 'x'.repeat(601) } },
      'The text of the validator type "string" in "texts" must be one line with at most 600',
    ],
    [
      'a description that is no text',
      { widgets: { line: { description: 1 as unknown as string } } },
      'The description of the widget type "line" in "texts" must be one line',
    ],
  ])('are a TypeError for %s', (_words, texts, message) => {
    expect(describeWith(texts)).toThrow(TypeError);
    expect(describeWith(texts)).toThrow(message);
  });

  it.each<[unknown, string]>([
    [null, 'The option "texts" must be an object.'],
    [[], 'The option "texts" must be an object.'],
    [{ widgets: null }, 'The key "widgets" of "texts" must be an object.'],
    [{ validators: 'x' }, 'The key "validators" of "texts" must be an object.'],
    [{ widgets: { line: null } }, 'The value of the widget type "line" in "texts" must be an'],
    [
      { widgets: { line: { events: null } } },
      'The key "events" of the widget type "line" in "texts" must be an object.',
    ],
  ])('are a TypeError with clear words for %j', (texts, message) => {
    expect(describeWith(texts as AppFormatTexts)).toThrow(TypeError);
    expect(describeWith(texts as AppFormatTexts)).toThrow(message);
  });

  it('can have 300 characters for a widget and 600 for a validator', () => {
    const texts = {
      widgets: { line: { description: 'x'.repeat(300) } },
      validators: { string: 'x'.repeat(600) },
    };

    expect(describeWith(texts)).not.toThrow();
  });
});

describe('the option `props`', () => {
  /** Gives the number after `+` in the line of each type. */
  const countsOf = (text: string): { [type: string]: number } => {
    const lines = partOf(text, 'The list of the widgets');
    const counts = lines.flatMap((line): [string, number][] => {
      const [, type, count] = /^- (\w+) .*\+(\d+)\}/.exec(line) ?? [];
      return type === undefined ? [] : [[type, Number(count)]];
    });
    return Object.fromEntries(counts);
  };

  it('is `short` by default, and `all` leaves no prop out', () => {
    const short = describeAppFormat(options);

    expect(short).toBe(describeAppFormat({ ...options, props: 'short' }));
    // The line of `monthRange` names `month`, whose line counts `nextIcon` already.
    expect(countsOf(short)).toEqual({ month: 1, monthRange: 2 });
    expect(countsOf(describeAppFormat({ ...options, props: 'all' }))).toEqual({});
  });

  it('refuses each other value', () => {
    const wrong = { ...options, props: 'long' as 'all' };

    expect(() => describeAppFormat(wrong)).toThrow(
      new TypeError('The option "props" of describeAppFormat must be "short" or "all".'),
    );
  });
});
