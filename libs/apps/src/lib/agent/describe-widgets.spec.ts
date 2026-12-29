import { describe, expect, it } from 'vitest';
import type { AppCatalog, AppCatalogEntry, AppPropShape } from '../catalog/app-catalog';
import { describeAppFormat, describePageFormat } from './describe-format';
import { FORMAT_OPTIONS, partOf, TEXTS, WIDGET_SET } from './describe-format.spec.utils';
import { validatePageBody } from '../validate/validate-page-body';
import { describeWidgets } from './describe-widgets';
import type { DescribeAppFormatOptions } from './format-options';

const COMPLETE_LINES = 'These are the complete lines of these types. They replace the short lines.';

/** Gives the lines of the widgets in the text for an app. */
function linesWith(options: Omit<DescribeAppFormatOptions, 'catalog'> = {}): string[] {
  return partOf(describeAppFormat({ catalog: WIDGET_SET, ...options }), 'The list of the widgets');
}
/** Gives the line of one type, with the space after its name. */
function lineOf(type: string, options: Omit<DescribeAppFormatOptions, 'catalog'> = {}): string {
  return linesWith(options).find((line) => line.startsWith(`- ${type} `)) ?? '';
}
/** Gives the names of the props that a line writes out. */
function propNamesIn(line: string): string[] {
  const props = /Props(?: of \w+ and)? \{(.*?)\}\./.exec(line)?.[1] ?? '';
  return [...props.matchAll(/(?:^|, )(\w+)\??: /g)].map(([, name]) => name);
}

describe('the line of a widget type', () => {
  it.each([
    ['line', '- line (input: string): Props {hint?: Text, icon?: string}.'],
    ['secretCode', '- secretCode (input: string, secret): Props {}.'],
    ['search', '- search (input: string): Events: filter.'],
    [
      'month',
      '- month (input: string): Props {hint?: Text, weekdayFormat?: "short"|"long"|"narrow", ' +
        'monthFormat?: "numeric"|"long"|"short", minDate?: string, maxDate?: string, ' +
        'nextIcon?: string}.',
    ],
    ['repeater', '- repeater (input: object[]): Props {template: object}.'],
    ['press', '- press (action): Props {tone?: "calm"|"loud"}. Events: click.'],
    [
      'grid2',
      '- grid2 (display): Props {title: Text, columns: {key: string (not empty), label?: Text}[] ' +
        '(not empty), rows?: {[key]: string|number|null}[]}. Events: click.',
    ],
    ['words', '- words (display): Props {text?: Text, level?: integer}.'],
    ['tree', '- tree (display): Props {root?: node}. node = {name: string, nodes?: node[]}.'],
    [
      'numbers',
      '- numbers (display): Props {columns?: integer (1 to 12)|"auto", ' +
        'step?: number (more than 0) (less than 10), least?: number (2 or more), ' +
        'most?: number (at most 5), code?: string (4 characters), pair?: number[] (2 to 3 items), ' +
        'free?: any, list?: any[], "a b"?: boolean, off?: false}.',
    ],
    [
      'box',
      '- box (layout): Props {title?: Text, subtitle?: Text}. subtitle needs title. ' +
        'Children (at most 3).',
    ],
    ['twoSides', '- twoSides (layout): Children (2). Events: change.'],
    ['stack', '- stack (layout)'],
  ])('has the facts of the catalog for %s', (type, line) => {
    expect(lineOf(type)).toBe(line);
  });

  it('has the description, the detail of each event and the example of the texts', () => {
    expect(lineOf('grid2', { texts: TEXTS })).toBe(
      '- grid2 (display): Records, one in each row. Props {title: Text, ' +
        'columns: {key: string (not empty), label?: Text}[] (not empty), ' +
        'rows?: {[key]: string|number|null}[]}. Events: click. ' +
        'Detail of click: `$event.detail.row` is the data of the row.',
    );
    expect(lineOf('repeater', { texts: TEXTS })).toBe(
      '- repeater (input: object[]): Props {template: object}. ' +
        `Example: ${JSON.stringify(TEXTS.widgets?.['repeater'].example)}`,
    );
  });

  it('has no example with a type that a document cannot use', () => {
    const allowedWidgets = ['repeater', 'line'];

    expect(lineOf('repeater', { texts: TEXTS, allowedWidgets })).toBe(
      '- repeater (input: object[]): Props {template: object}.',
    );
  });

  it('marks an input whose value has a date and a time', () => {
    expect(lineOf('meeting')).toBe('- meeting (input, local time): Props of month.');
  });

  it('names no event `load`, and says one time which events every input sends', () => {
    const lines = linesWith();

    expect(lines[0]).toBe('Every input sends change and blur.');
    expect(lines.join('\n')).not.toContain('load');
    expect(linesWith({ allowedWidgets: ['line', 'words'] })).toEqual([
      '- line (input: string): Props {hint?: Text, icon?: string}. Events: change, blur.',
      '- words (display): Props {text?: Text, level?: integer}.',
    ]);
  });

  it('names the event `load` for a page body, because an event of the host can handle it', () => {
    const linesOfPage = (allowedWidgets?: string[]) => {
      const text = describePageFormat({ catalog: WIDGET_SET, allowedWidgets });
      return partOf(text, 'The list of the widgets');
    };
    const widget = { kind: 'input', type: 'line', path: 'a', on: { load: 'opened' } };
    const options = { catalog: WIDGET_SET, hostEvents: { opened: { events: ['load'] as const } } };

    expect(validatePageBody({ body: [widget] }, options).issues).toEqual([]);
    expect(linesOfPage(['line', 'month'])[0]).toBe('Every input sends load, change and blur.');
    expect(linesOfPage()).toContain(
      '- press (action): Props {tone?: "calm"|"loud"}. Events: load, click.',
    );
  });
});

describe('the type of a prop', () => {
  const word = { type: 'string' } as const;
  const translation = {
    type: 'object',
    properties: { key: word, default: word, params: { type: 'object' } },
  } as const;
  /** Gives the line of a type with the one prop `n`. */
  const lineWith = (shape: AppPropShape, more: Partial<AppCatalogEntry> = {}) => {
    const catalog: AppCatalog = {
      a: { kind: 'display', events: [], props: { n: shape }, ...more },
    };
    return partOf(describeAppFormat({ catalog }), 'The list of the widgets')[0];
  };

  it.each<[string, AppPropShape, string]>([
    ['a text or its translation', { anyOf: [word, translation] }, 'Text'],
    [
      'a third branch beside a text and its translation',
      { anyOf: [word, translation, { type: 'number' }] },
      'string|{key?: string, default?: string, params?: object}|number',
    ],
    [
      'a number or a translation',
      { anyOf: [{ type: 'number' }, translation] },
      'number|{key?: string, default?: string, params?: object}',
    ],
    [
      'an object that only looks like a translation',
      { anyOf: [word, { type: 'object', properties: { key: word } }] },
      'string|{key?: string}',
    ],
    ['two texts', { anyOf: [word, { type: 'string', format: 'link-url' }] }, 'string'],
    [
      'an object that says nothing about its other keys',
      { type: 'object', properties: { a: word } },
      '{a?: string}',
    ],
    [
      'an object that can have each other key',
      { type: 'object', properties: { a: word }, additionalProperties: true },
      '{a?: string, [key]: any}',
    ],
    ['an object with no named key', { type: 'object', additionalProperties: true }, 'object'],
  ])('is right for %s', (_words, shape, written) => {
    expect(lineWith(shape)).toBe(`- a (display): Props {n?: ${written}}.`);
  });

  it('has the same name as its definition', () => {
    expect(lineWith({ $ref: '#/$defs/a.b' }, { $defs: { 'a.b': word } })).toBe(
      '- a (display): Props {n?: "a.b"}. "a.b" = string.',
    );
  });

  it('stands before the props that need other props', () => {
    const props = { n: word, b: word, c: word };

    expect(lineWith(word, { props, dependentRequired: { n: ['b', 'c'] } })).toBe(
      '- a (display): Props {n?: string, b?: string, c?: string}. n needs b, c.',
    );
  });
});

describe('the marks of an input', () => {
  it.each<[Partial<AppCatalogEntry>, string]>([
    [{ dateTime: 'value' }, 'input, local time'],
    [{ dateTime: 'range' }, 'input, local time'],
    [{ sensitive: true }, 'input, secret'],
    [{ sensitive: false }, 'input'],
  ])('are right for %o', (entry, marks) => {
    const catalog: AppCatalog = { a: { kind: 'input', events: [], ...entry } };

    expect(partOf(describeAppFormat({ catalog }), 'The list of the widgets')).toEqual([
      `- a (${marks})`,
    ]);
  });
});

describe('the events of the inputs', () => {
  const linesOf = (events: { [type: string]: AppCatalogEntry['events'] }) => {
    const catalog = Object.fromEntries(
      Object.entries(events).map(([type, names]) => [type, { kind: 'input', events: names }]),
    ) as AppCatalog;
    return partOf(describeAppFormat({ catalog }), 'The list of the widgets');
  };

  it('stand in the first sentence only when every input has them', () => {
    expect(linesOf({ a: ['change', 'filter'], b: ['change'] })).toEqual([
      'Every input sends change.',
      '- a (input): Events: filter.',
      '- b (input)',
    ]);
  });

  it('never have `load` in this sentence', () => {
    expect(linesOf({ a: ['load', 'change'], b: ['load', 'change'] })[0]).toBe(
      'Every input sends change.',
    );
  });

  it('have a detail only when the texts have one', () => {
    const catalog: AppCatalog = { a: { kind: 'display', events: ['toString', 'click'] } } as never;
    const texts = { widgets: { a: { events: { click: 'The row.' } } } };

    expect(partOf(describeAppFormat({ catalog, texts }), 'The list of the widgets')).toEqual([
      '- a (display): Events: toString, click. Detail of click: The row.',
    ]);
  });
});

describe('the props that a line leaves out', () => {
  it('are the minor props of the texts, and the line counts them', () => {
    const line = lineOf('month', { texts: TEXTS });

    expect(line).toContain('One date in months. Props {hint?: Text, ');
    expect(line).toContain(', maxDate?: string, +1}.');
    expect(line).not.toContain('nextIcon');
  });

  it('never have a required prop, and a name that is no prop does not count', () => {
    const texts = { widgets: { grid2: { minorProps: ['title', 'rows', 'colour'] } } };

    expect(lineOf('grid2', { texts })).toBe(
      '- grid2 (display): Props {title: Text, ' +
        'columns: {key: string (not empty), label?: Text}[] (not empty), +1}. Events: click.',
    );
  });

  it('are in the text with `props: "all"`', () => {
    const lines = linesWith({ texts: TEXTS, props: 'all' });

    expect(lines.join('\n')).not.toContain('+');
    expect(lines.find((line) => line.startsWith('- month '))).toContain('nextIcon?: string}.');
  });
});

describe('a type that has all props of another type', () => {
  it('names the other type and writes only its own props', () => {
    expect(lineOf('monthRange')).toBe(
      '- monthRange (input: {start: string, end?: string}): Props of month and ' +
        '{separator?: Text, startIcon?: string, endIcon?: string}.',
    );
    expect(lineOf('monthRange', { texts: TEXTS })).toBe(
      '- monthRange (input: {start: string, end?: string}): Props of month and ' +
        '{separator?: Text, +2}.',
    );
  });

  it('counts the props that only the other line has just one time', () => {
    const textsWith = (minorProps: string[]) => ({
      widgets: { month: { minorProps: ['nextIcon'] }, monthRange: { minorProps } },
    });
    const { props = {} } = WIDGET_SET['monthRange'];
    const linesOfBoth = (minorProps: string[]) => {
      const options = { texts: textsWith(minorProps) };
      return [lineOf('month', options), lineOf('monthRange', options)];
    };
    const countIn = (line: string) => Number(/\+(\d+)\}/.exec(line)?.[1] ?? 0);

    for (const minorProps of [['nextIcon', 'startIcon', 'endIcon'], ['nextIcon'], []]) {
      const [month, range] = linesOfBoth(minorProps);
      expect(range).toContain('Props of month and {');
      const listed = new Set([...propNamesIn(month), ...propNamesIn(range)]).size;
      // A prop that the line of `month` counts can stand with its name in the other line.
      const isNamedHere = minorProps.includes('nextIcon') ? 0 : 1;
      expect(listed + countIn(month) + countIn(range) - isNamedHere).toBe(
        Object.keys(props).length,
      );
    }
  });

  it('names no type with a prop that it does not have, also when the line only counts it', () => {
    const { nextIcon, ...props } = WIDGET_SET['month'].props ?? {};
    const catalog: AppCatalog = {
      month: WIDGET_SET['month'],
      week: { kind: 'input', events: [], props: { ...props, a: {} } },
      day: { kind: 'input', events: [], props: { ...props, a: {}, nextIcon: { type: 'number' } } },
    };
    const minorProps = ['nextIcon'];
    const texts = { widgets: { month: { minorProps }, day: { minorProps } } };
    const lines = partOf(describeAppFormat({ catalog, texts }), 'The list of the widgets');

    expect(nextIcon).toEqual({ type: 'string' });
    expect(lines[0]).toMatch(/, \+1\}\./);
    expect(lines[1]).toMatch(/^- week \(input\): Props \{hint\?: Text, /);
    expect(lines[2]).toMatch(/^- day \(input\): Props of week and \{\+1\}/);
  });

  it('has a complete line when the document cannot use the other type', () => {
    const line = lineOf('monthRange', { allowedWidgets: ['monthRange'] });

    expect(line).toContain('Props {hint?: Text, weekdayFormat?: ');
  });

  it('names no type whose counted prop has another type here', () => {
    const { props } = WIDGET_SET['month'];
    const catalog: AppCatalog = {
      month: { kind: 'input', events: [], props },
      other: { kind: 'input', events: [], props: { ...props, nextIcon: { type: 'number' } } },
    };
    const minorProps = ['nextIcon'];
    const texts = { widgets: { month: { minorProps }, other: { minorProps } } };

    expect(describeAppFormat({ catalog, texts })).not.toContain('Props of month');
  });

  it('names the type that counts fewer props when both lines list the same ones', () => {
    const { props } = WIDGET_SET['month'];
    const catalog: AppCatalog = {
      monthRange: { kind: 'input', events: [], props: { ...props, separator: {} } },
      month: { kind: 'input', events: [], props },
    };
    const minorProps = ['nextIcon', 'separator'];
    const texts = { widgets: { month: { minorProps }, monthRange: { minorProps } } };
    const lines = partOf(describeAppFormat({ catalog, texts }), 'The list of the widgets');

    // The other way is false, because `month` does not have the prop `separator`.
    expect(lines[0]).toBe('- monthRange (input): Props of month and {+1}.');
    expect(lines[1]).toMatch(/^- month \(input\): Props \{hint\?: Text, .*, \+1\}\.$/);
  });

  it('names no type with only a few props, because the props themselves are shorter', () => {
    const catalog: AppCatalog = {
      short: { kind: 'display', events: [], props: { size: { type: 'number' } } },
      long: {
        kind: 'display',
        events: [],
        props: { size: { type: 'number' }, color: { type: 'string' } },
      },
    };

    expect(partOf(describeAppFormat({ catalog }), 'The list of the widgets')).toEqual([
      '- short (display): Props {size?: number}.',
      '- long (display): Props {size?: number, color?: string}.',
    ]);
  });

  it('names a type whose own line has every prop, so nobody follows two names', () => {
    const props = Object.fromEntries(
      Array.from({ length: 12 }, (_unused, index) => [`numberOfPart${index}`, { type: 'number' }]),
    ) as NonNullable<AppCatalog[string]['props']>;
    const entry = { kind: 'display', events: [] } as const;
    const catalog: AppCatalog = {
      third: { ...entry, props: { ...props, a: {}, b: {} } },
      second: { ...entry, props: { ...props, a: {} } },
      first: { ...entry, props },
      other: { ...entry, props: { ...props, numberOfPart0: { type: 'string' } } },
    };

    const lines = partOf(describeAppFormat({ catalog }), 'The list of the widgets');

    expect(lines[0]).toBe('- third (display): Props of first and {a?: any, b?: any}.');
    expect(lines[1]).toBe('- second (display): Props of first and {a?: any}.');
    expect(lines[2]).toMatch(/^- first \(display\): Props \{numberOfPart0\?: number, /);
    // One prop has another type, so the line cannot name the first type.
    expect(lines[3]).toMatch(/^- other \(display\): Props \{numberOfPart0\?: string, /);
  });
});

describe('the smallest number of characters for which a line names another type', () => {
  const entry = { kind: 'display', events: [] } as const;
  /** Gives three props with a number of characters together, separators included. */
  const propsWith = (size: number) => ({
    a: { const: 'x'.repeat(26) },
    b: { const: 'x'.repeat(26) },
    c: { const: 'x'.repeat(size - 74) },
  });
  const lineOfMore = (size: number): string => {
    const catalog: AppCatalog = {
      base: { ...entry, props: propsWith(size) },
      more: { ...entry, props: { ...propsWith(size), z: { type: 'string' } } },
    };
    return partOf(describeAppFormat({ catalog }), 'The list of the widgets')[1];
  };

  it('is 100', () => {
    expect(lineOfMore(100)).toBe('- more (display): Props of base and {z?: string}.');
    expect(lineOfMore(99)).toMatch(/^- more \(display\): Props \{a\?: "x+", .*, z\?: string\}\.$/);
  });

  it('gives the type with the longest props when a line can name two', () => {
    const small = { a: { const: 'x'.repeat(110) } };
    const large = { b: { const: 'y'.repeat(120) } };
    const catalog: AppCatalog = {
      small: { ...entry, props: small },
      large: { ...entry, props: large },
      both: { ...entry, props: { ...small, ...large } },
    };

    expect(partOf(describeAppFormat({ catalog }), 'The list of the widgets')[2]).toMatch(
      /^- both \(display\): Props of large and \{a\?: "x+"\}\.$/,
    );
  });
});

describe('the list of the widgets', () => {
  it('has one line for each type of the catalog, in its order', () => {
    const names = linesWith()
      .slice(1)
      .map((line) => /^- (\w+) /.exec(`${line} `)?.[1]);

    expect(names).toEqual(Object.keys(WIDGET_SET));
  });

  it('has only the allowed types, in the order of the catalog', () => {
    const lines = linesWith({ allowedWidgets: ['words', 'press', 'line'] });

    expect(lines.map((line) => line.slice(0, 7))).toEqual(['- line ', '- press', '- words']);
    expect(linesWith({ allowedWidgets: ['line', 'words', 'press'] })).toEqual(lines);
  });

  it('refuses an allowed type that the catalog does not have, as the validator does', () => {
    expect(() => linesWith({ allowedWidgets: ['lines'] })).toThrow(
      'Invalid option "allowedWidgets" of describeAppFormat.',
    );
  });
});

describe('describeWidgets', () => {
  const options = FORMAT_OPTIONS;

  it('gives every prop of a type and all of its events', () => {
    expect(describeWidgets(['month'], options)).toBe(
      `${COMPLETE_LINES}\n` +
        '- month (input: string): One date in months. Props {hint?: Text, ' +
        'weekdayFormat?: "short"|"long"|"narrow", monthFormat?: "numeric"|"long"|"short", ' +
        'minDate?: string, maxDate?: string, nextIcon?: string}. Events: load, change, blur.',
    );
  });

  it('writes the props of each type out, also when another type has them', () => {
    const [, , line] = describeWidgets(['monthRange', 'month'], options).split('\n');

    expect(propNamesIn(line)).toEqual(Object.keys(WIDGET_SET['monthRange'].props ?? {}));
  });

  it('gives the lines in the order of the catalog, each one time', () => {
    const lines = describeWidgets(['words', 'line', 'words'], options).split('\n');

    expect(lines.map((line) => line.slice(0, 7))).toEqual(['These a', '- line ', '- words']);
  });

  it('gives an empty text for an empty list', () => {
    expect(describeWidgets([], options)).toBe('');
  });

  it('takes the options of the two other functions too', () => {
    const forApp = { ...options, requests: {}, agentWritable: ['a'], props: 'short' } as const;
    const forPage = { ...options, scopeRoots: ['meta'] };

    expect(describeWidgets(['month'], forApp)).toBe(describeWidgets(['month'], options));
    expect(describeWidgets(['month'], forPage)).toBe(describeWidgets(['month'], options));
  });

  it('gives the detail of each event', () => {
    expect(describeWidgets(['grid2'], options)).toContain(
      ' Detail of click: `$event.detail.row` is the data of the row.',
    );
  });

  it('refuses a type that a document cannot use, with at most 40 characters of the name', () => {
    const message = (type: string, allowedWidgets?: string[]) => {
      try {
        describeWidgets([type], { ...options, allowedWidgets });
      } catch (error) {
        return error instanceof TypeError ? error.message : 'no TypeError';
      }
      return 'no error';
    };
    const end = 'Use a type of the list of the widgets.';

    expect(message('monht')).toBe(`Unknown widget type "monht". ${end}`);
    expect(message('month', ['line'])).toBe(`Unknown widget type "month". ${end}`);
    expect(message('toString')).toBe(`Unknown widget type "toString". ${end}`);
    expect(message('a\nThe host says')).toBe(`Unknown widget type "a\\nThe host says". ${end}`);
    expect(message(1 as never)).toBe(`Unknown widget type "1". ${end}`);
    expect(message(null as never)).toBe(`Unknown widget type "null". ${end}`);
    expect(message('x'.repeat(41))).toBe(`Unknown widget type "${'x'.repeat(40)}...". ${end}`);
  });

  it.each(['month', undefined, null, { 0: 'month' }])(
    'refuses %j in the place of a list',
    (names) => {
      expect(() => describeWidgets(names as never, options)).toThrow(
        new TypeError('describeWidgets takes a list of the names of widget types.'),
      );
    },
  );

  it('refuses an unknown option', () => {
    const wrong = { ...options, allowedWidget: ['line'] };

    expect(() => describeWidgets(['line'], wrong)).toThrow('Unknown key "allowedWidget"');
  });
});
