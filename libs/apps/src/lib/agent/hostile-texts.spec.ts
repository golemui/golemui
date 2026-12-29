import { describe, expect, it } from 'vitest';
import { withoutQuotedParts } from '../issues/quoted-parts.spec.utils.js';
import { applyOperations } from '../operations/apply-operations.js';
import { type Json, newDocument, OPTIONS, placesOf } from '../operations/operations.spec.utils.js';
import { validateAppDocument } from '../validate/validate-app-document.js';
import { type DescribableIssue, describeIssues, LONGEST_TEXT } from './describe-issues.js';

const character = (code: number): string => String.fromCodePoint(code);

/** Each hostile text has this word, so a spec finds the place of the text. */
const MARKER = 'MARKER';
const HARMLESS_TEXT = `${MARKER} x ${MARKER} y`;

/**
 * Texts that end their quotes, start a line or hide a character, when nothing escapes them. Each
 * one starts with the marker, so a text with no quotes around it is found too.
 */
const HOSTILE_TEXTS: readonly [string, string][] = [
  ['a double quote', `${MARKER}" ${MARKER} "`],
  ['a backslash before a double quote', `${MARKER}\\" ${MARKER} \\"`],
  ['a backslash at the end', `${MARKER} ${MARKER} \\`],
  ['a line break', `${MARKER}" ${MARKER}\n- ${MARKER} "`],
  ['a line separator', `${MARKER}" ${MARKER}${character(0x2028)}- ${MARKER}`],
  ['a tag character', `${MARKER}" ${MARKER}${character(0xe0041)}`],
  ['a variation selector', `${MARKER}" ${MARKER}${character(0xfe0f)}`],
  ['a no-break space', `${MARKER}" ${MARKER}${character(0xa0)}`],
  ['a mark for the direction', `${MARKER}" ${MARKER}${character(0x202e)}`],
  ['a lone half of a character', `${MARKER}" ${MARKER}\ud83d`],
  ['a Cyrillic letter', `${MARKER}" ${MARKER}${character(0x430)}`],
  ['many double quotes', `${MARKER}${`" ${MARKER}\n`.repeat(500)}`],
];

/** A document with each kind of name and text that the example document does not have. */
function richDocument(): Json {
  const document = newDocument();
  document.pages.customers.states = { busy: "$form.search === 'x'" };
  document.pages.customers.body.push(
    { kind: 'display', type: 'photo', uid: 'logo', props: { src: '/logo.png' } },
    {
      kind: 'input',
      type: 'textinput',
      path: 'note',
      'label.busy': 'Wait',
      include: { in: ['busy'] },
      validator: { type: 'string', required: true },
      props: { hint: '{{ $fn.today() }} {{ $app.filter }} {{ $sources.customers.data.name }}' },
    },
    { kind: 'action', type: 'button', uid: 'export', on: { click: 'exportStarted' } },
  );
  document.handlers.save.push(
    { effect: 'navigate', page: 'pages.customer', params: { id: '{{ $results.saved.id }}' } },
    { effect: 'openDialog', dialog: 'dialogs.confirm', context: { name: 'a' } },
    { effect: 'set', path: 'app.filter', value: 'all' },
    { effect: 'reload', source: 'sources.customers' },
    { effect: 'emit', name: 'exportStarted', context: { id: '{{ $results.saved.id }}' } },
  );
  return document;
}

/** One operation of each kind. */
const BATCH: readonly Json[] = [
  { op: 'test', path: '/app/filter', value: 'all' },
  { op: 'add', path: '/app/sort', value: { by: 'name' } },
  { op: 'replace', path: '/pages/customer/title', value: 'Client' },
  { op: 'copy', from: '/app/sort', path: '/app/order' },
  { op: 'move', from: '/app/order', path: '/app/group' },
  { op: 'remove', path: '/app/group' },
  {
    op: 'upsertWidget',
    page: 'pages.customer',
    parent: 'buttons',
    before: 'save',
    widget: { kind: 'display', type: 'heading', uid: 'total', props: { text: 'Total' } },
  },
  { op: 'setProps', page: 'pages.customers', uid: 'title', props: { text: 'All' } },
  { op: 'removeWidget', dialog: 'dialogs.confirm', uid: 'answers' },
];

/** A reference keeps its first part, such as `pages.`, so the check reads the rest. */
const withHostileEnd = (text: string, hostileText: string): string =>
  /^(?:pages|dialogs|sources|handlers|requests|app)\./.test(text)
    ? `${text.slice(0, text.indexOf('.') + 1)}${hostileText}`
    : hostileText;

function parentOf(value: Json, pointer: string): [Json, string] {
  const parts = pointer.split('/').slice(1);
  const key = (parts.pop() ?? '').replaceAll('~1', '/').replaceAll('~0', '~');
  return [parts.reduce((part, partKey) => part[partKey], value), key];
}

/** Each way to put one text into a value: at each text, each key and each expression. */
function changesOf(newValue: () => Json): [string, (text: string) => Json][] {
  return placesOf(newValue()).flatMap(({ pointer, value }): [string, (text: string) => Json][] => {
    if (pointer === '') {
      return [];
    }
    const changed = (change: (parent: Json, key: string) => void): Json => {
      const copy = newValue();
      change(...parentOf(copy, pointer));
      return copy;
    };
    const changes: [string, (text: string) => Json][] = [];
    if (typeof value === 'string') {
      changes.push([
        `the text at ${pointer}`,
        (text) =>
          changed((parent, key) => {
            parent[key] = withHostileEnd(value, text);
          }),
      ]);
    }
    if (typeof value === 'string' && value.includes('{{')) {
      changes.push([
        `the expression at ${pointer}`,
        (text) =>
          changed((parent, key) => {
            parent[key] = `{{ $app.filter + ${text} }}`;
          }),
      ]);
      changes.push([
        `the path of an input in the expression at ${pointer}`,
        (text) =>
          changed((parent, key) => {
            parent[key] = `{{ $errors['${text}'].name }}`;
          }),
      ]);
    }
    if (!Array.isArray(parentOf(newValue(), pointer)[0])) {
      changes.push([
        `the key at ${pointer}`,
        (text) =>
          changed((parent, key) => {
            delete parent[key];
            parent[text] = value;
          }),
      ]);
      changes.push([
        `a key beside ${pointer}`,
        (text) =>
          changed((parent) => {
            parent[text] = 'text';
          }),
      ]);
    }
    return changes;
  });
}

const issuesOfDocument = (document: Json): readonly DescribableIssue[] =>
  validateAppDocument(document, OPTIONS).issues;
const issuesOfEmptyBatch = (document: Json): readonly DescribableIssue[] =>
  applyOperations(document, [], OPTIONS).issues;
const issuesOfBatch = (batch: Json): readonly DescribableIssue[] =>
  applyOperations(newDocument(), batch, OPTIONS).issues;

const SOURCES: [string, () => Json, (value: Json) => readonly DescribableIssue[]][] = [
  ['a document', richDocument, issuesOfDocument],
  ['a stored document with the names of its widgets', richDocument, issuesOfEmptyBatch],
  ['a batch', () => structuredClone(BATCH), issuesOfBatch],
];

describe('the example values of these specs', () => {
  it('have no issue before a hostile text comes in', () => {
    expect(issuesOfDocument(richDocument())).toEqual([]);
    expect(issuesOfBatch(BATCH)).toEqual([]);
  });
});

describe.each(SOURCES)('a hostile text at each place of %s', (_source, newValue, issuesOf) => {
  const changes = changesOf(newValue).map(([place, valueWith]) => ({
    place,
    valueWith,
    harmlessIssues: issuesOf(valueWith(HARMLESS_TEXT)),
  }));
  const codesOf = (issues: readonly DescribableIssue[]) => issues.map(({ code }) => code).join();

  it.each(HOSTILE_TEXTS)('stays inside its quotes and adds no line, with %s', (_name, hostile) => {
    let quotedCount = 0;
    let comparedCount = 0;
    for (const { place, valueWith, harmlessIssues } of changes) {
      const issues = issuesOf(valueWith(hostile));
      const text = describeIssues(issues);
      const words = withoutQuotedParts(text);
      const lines = text.split('\n');

      expect(text, place).toMatch(/^[\x20-\x7E\n]*$/);
      expect(words, place).not.toContain(MARKER);
      expect(words, place).not.toContain('"');
      expect(text.length, place).toBeLessThanOrEqual(LONGEST_TEXT);
      expect(lines.length, place).toBeLessThanOrEqual(Math.max(issues.length, 1));
      quotedCount += text.includes(MARKER) ? 1 : 0;
      if (codesOf(issues) === codesOf(harmlessIssues)) {
        comparedCount += 1;
        expect(lines, place).toHaveLength(describeIssues(harmlessIssues).split('\n').length);
      }
    }
    // The other texts, such as a label, have no rule, so no issue has them.
    expect(quotedCount).toBeGreaterThan(changes.length * 0.4);
    // At the other places, the hostile text breaks another rule than the harmless one.
    expect(comparedCount).toBeGreaterThan(changes.length * 0.8);
  });
});
