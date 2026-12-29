import type { AppCatalog, AppDocument } from '@golemui/apps';
import {
  type DescribeAppFormatOptions,
  describeAppFormat,
  describePageFormat,
  describeWidgets,
} from '@golemui/apps/agent';
import { type AppOperation, applyOperations } from '@golemui/apps/operations';
import { describe, expect, it } from 'vitest';
import { guiCatalog } from './gui-catalog.generated';
import { guiCatalogTexts } from './gui-catalog-texts';
import { guiExampleApp } from './gui-example-app';
import { EXAMPLE_REQUESTS } from './gui-example-app.spec.utils';
import { guiMinorProps } from './gui-minor-props';

const catalog: AppCatalog = guiCatalog;
const types = Object.keys(catalog);
const OPTIONS = { catalog, texts: guiCatalogTexts };
const APP_TEXT = describeAppFormat(OPTIONS);
const APP_TEXT_WITH_HOST = describeAppFormat({ ...OPTIONS, requests: EXAMPLE_REQUESTS });
const PAGE_TEXT = describePageFormat(OPTIONS);

/** The types that most forms and pages need. */
const NORMAL_TYPES = [
  'alert',
  'badge',
  'button',
  'card',
  'checkbox',
  'chart',
  'currency',
  'datePicker',
  'dateTimePicker',
  'dropdown',
  'fileUpload',
  'grid',
  'image',
  'link',
  'number',
  'radiogroup',
  'repeater',
  'select',
  'table',
  'tabs',
  'textarea',
  'textinput',
  'typography',
];

/** A widget set of another package. It has no type of the gui widgets. */
const OTHER_CATALOG: AppCatalog = {
  words: { kind: 'input', props: {}, events: ['load', 'change', 'blur'] },
  press: { kind: 'action', props: {}, events: ['load', 'click'] },
};

/** A host with each part, so the text has each of its rules. */
const FULL_HOST: Omit<DescribeAppFormatOptions, 'catalog'> = {
  requests: EXAMPLE_REQUESTS,
  functions: { initials: {} },
  hostEvents: { saved: {} },
  validators: { string: {} },
  imageOrigins: ['https://images.example.com'],
  agentWritable: ['status'],
};

/** The lines of a part of a text, with no title. */
function linesOfPart(text: string, title: string): string[] {
  const [, part = ''] = text.split(`\n## ${title}\n`);
  return part.split('\n\n## ')[0].split('\n');
}

/** The line of one widget type or of one validator type. */
function lineOf(text: string, title: string, type: string): string {
  const lines = linesOfPart(text, title).filter((line) => new RegExp(`^- ${type}\\b`).test(line));
  expect(lines, type).toHaveLength(1);
  return lines[0];
}

/** The complete line of one type, for a model that asks for it. */
function completeLineOf(type: string): string {
  return describeWidgets([type], OPTIONS).split('\n').slice(1).join('\n');
}

function countOf(text: string, part: string): number {
  return text.split(part).length - 1;
}

/** The parts between the braces that open at a position, cut at each comma of the first level. */
function partsInBraces(line: string, start: number): string[] {
  const parts = [''];
  let depth = 0;
  for (const character of line.slice(start)) {
    if ('{(['.includes(character)) {
      depth += 1;
    } else if ('})]'.includes(character)) {
      depth -= 1;
    }
    if (depth === 0) {
      break;
    }
    if (depth === 1 && character === ',') {
      parts.push('');
    } else {
      parts[parts.length - 1] += character;
    }
  }
  return parts.map((part) => part.replace(/^\{/, '').trim()).filter((part) => part !== '');
}

/** What a line says about the props: the other type that it names, its own names, and `+N`. */
function propsOf(line: string): { base?: string; names: string[]; count: number } {
  const start = /\. Props (?:of (\w+)(?: and |\.)|(?=\{))/.exec(line);
  const parts =
    start === null || line[start.index + start[0].length] !== '{'
      ? []
      : partsInBraces(line, start.index + start[0].length);
  const counts = parts.filter((part) => /^\+\d+$/.test(part)).map(Number);
  const names = parts.filter((part) => !part.startsWith('+')).map((part) => part.split(/\??:/)[0]);
  return { base: start?.[1], names, count: counts[0] ?? 0 };
}

describe('the size of the texts about the gui widgets', () => {
  // A model gets the complete text with each request, so its size is a cost. Each limit is a little
  // above the size of now. `each` is the number of characters for the line of a widget type, so a
  // new type raises the limits. Another change that goes over a limit must make a text shorter
  // without the loss of a fact, or raise the limit and give the reason in its pull request.
  it.each([
    { text: 'an app', size: APP_TEXT.length, rest: 30_700, lines: types.length, each: 350 },
    {
      text: 'an app of a host with 5 requests',
      size: APP_TEXT_WITH_HOST.length,
      rest: 32_000,
      lines: types.length,
      each: 350,
    },
    { text: 'a page body', size: PAGE_TEXT.length, rest: 9_300, lines: types.length, each: 320 },
    {
      text: 'a page body with the normal types',
      size: describePageFormat({ ...OPTIONS, allowedWidgets: NORMAL_TYPES }).length,
      rest: 9_300,
      lines: NORMAL_TYPES.length,
      each: 370,
    },
  ])('is below the limit for $text', ({ text, size, rest, lines, each }) => {
    const limit = rest + lines * each;
    console.info(`${text}: ${size} characters, limit ${limit}`);

    expect(size).toBeLessThanOrEqual(limit);
  });

  it('is at most 1700 characters for the complete line of a type', () => {
    const longLines = types.filter((type) => completeLineOf(type).length > 1_700);

    expect(longLines).toEqual([]);
  });
});

describe('the text about the format of an app', () => {
  it('has the description, the details and the example of each widget type one time', () => {
    for (const type of types) {
      const line = lineOf(APP_TEXT, 'The list of the widgets', type);
      const { description = '', events = {}, example } = guiCatalogTexts.widgets?.[type] ?? {};

      expect(countOf(line, `): ${description} `), type).toBe(1);
      for (const [event, text] of Object.entries(events)) {
        expect(countOf(line, `Detail of ${event}: ${text}`), type).toBe(1);
      }
      expect(countOf(line, 'Example: '), type).toBe(example === undefined ? 0 : 1);
      if (example !== undefined) {
        expect(JSON.parse(line.split('Example: ')[1])).toEqual(example);
      }
    }
  });

  it('has the rules of each validator type one time', () => {
    const { validators = {} } = guiCatalogTexts;
    const [, ...lines] = linesOfPart(APP_TEXT, 'The list of the validators');

    expect(lines).toEqual(Object.entries(validators).map(([type, text]) => `- ${type}: ${text}`));
  });

  // A model reads the line of a type and the line of the type that it names, so both together must
  // have each prop: the name of an important one, and the number of the others.
  it('names or counts each prop of each widget type', () => {
    const lines = new Map(
      types.map((type) => [type, propsOf(lineOf(APP_TEXT, 'The list of the widgets', type))]),
    );

    expect([...lines.values()].some(({ base }) => base !== undefined)).toBe(true);
    for (const [type, { base, names, count }] of lines) {
      const baseProps = base === undefined ? undefined : lines.get(base);
      const minorProps: readonly string[] = guiCatalogTexts.widgets?.[type]?.minorProps ?? [];
      const allProps = Object.keys(catalog[type]?.props ?? {});

      expect(baseProps?.base, type).toBeUndefined();
      expect([...names, ...(baseProps?.names ?? [])].sort(), type).toEqual(
        allProps.filter((name) => !minorProps.includes(name)).sort(),
      );
      expect(count + (baseProps?.count ?? 0), type).toBe(minorProps.length);
    }
  });

  it('has the example as operations that make it from a new app', () => {
    const lines = linesOfPart(APP_TEXT_WITH_HOST, 'An example');
    const operations: AppOperation[] = JSON.parse(lines.slice(lines.indexOf('[')).join('\n'));
    const newApp: AppDocument = {
      formatVersion: 1,
      start: 'pages.home',
      pages: { home: { path: '/', body: [] } },
    };

    const result = applyOperations(newApp, operations, { catalog, requests: EXAMPLE_REQUESTS });

    expect(result).toMatchObject({ ok: true, value: guiExampleApp, issues: [] });
  });
});

describe('the text about the format of a page body', () => {
  it('has the description of each widget type one time, and no example app', () => {
    for (const type of types) {
      const { description = '' } = guiCatalogTexts.widgets?.[type] ?? {};
      const line = lineOf(PAGE_TEXT, 'The list of the widgets', type);
      expect(countOf(line, `): ${description} `), type).toBe(1);
    }
    expect(PAGE_TEXT).not.toContain('## An example');
  });
});

describe('the complete lines of the widget types', () => {
  it('have the name of each prop, also of each one that only replaces a default text or icon', () => {
    for (const type of types) {
      expect(propsOf(completeLineOf(type)), type).toEqual({
        base: undefined,
        names: Object.keys(catalog[type]?.props ?? {}),
        count: 0,
      });
    }
    expect(completeLineOf('calendar')).toContain(guiMinorProps.calendar[0]);
  });
});

// Another widget set can have none of these types. The rules name only `repeater`, which each
// widget set needs for a list of rows.
describe('the rules for each widget set', () => {
  it.each([
    { text: 'an app', rules: describeAppFormat({ ...FULL_HOST, catalog: OTHER_CATALOG }) },
    { text: 'a page body', rules: describePageFormat({ catalog: OTHER_CATALOG }) },
  ])('name no gui widget type except `repeater`, for $text', ({ rules }) => {
    const code = [...rules.matchAll(/`([^`]+)`/g)].map(([, words]) => words);
    // `cc-number` is one name, and not the type `number`.
    const names = new Set(code.flatMap((words) => words.split(/[^\w-]+/)));

    expect(names).toContain('template');
    expect(types.filter((type) => type !== 'repeater' && names.has(type))).toEqual([]);
  });
});
