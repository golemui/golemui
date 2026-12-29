import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { withoutQuotedParts } from '../issues/quoted-parts.spec.utils.js';
import { appOf, stepsApp } from '../runtime/handlers/handlers.spec.utils.js';
import { openPage } from '../runtime/testing/open-page.js';
import { refusal, runApp, type TestRefusal } from '../runtime/testing/run-app.js';
import { button, input, type Json, text } from '../runtime/testing/widgets.js';
import { type DescribableIssue, describeIssues } from './describe-issues.js';

const MARKER = 'MARKER';
const LINE_SEPARATOR = String.fromCodePoint(0x2028);
/**
 * The text of a server. It ends its quotes and starts two lines, when nothing escapes it. It starts
 * with the marker, so a text with no quotes around it is found too.
 */
const HOSTILE_TEXT = `${MARKER}" ${MARKER}\n- ${MARKER}${LINE_SEPARATOR}- "`;

/** Checks that the text has the marker, each time inside a quoted text, in one line. */
function expectOneQuotedLine(issues: readonly DescribableIssue[]): void {
  const result = describeIssues(issues);

  expect(result).toMatch(/^- [\x20-\x7E]*$/);
  expect(result).toContain(MARKER);
  expect(withoutQuotedParts(result)).not.toMatch(new RegExp(`${MARKER}|"`));
}

describe('the text of a server', () => {
  const save: Json[] = [
    {
      effect: 'request',
      request: 'requests.orders.update',
      onError: [{ effect: 'formErrors', issues: '{{ $error.fields }}' }],
    },
  ];

  // The runtime writes the cause of a failed request to the console.
  beforeEach(() => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it.each<[string, TestRefusal | Error]>([
    ['an Error', new Error(HOSTILE_TEXT)],
    ['the message of a rejection', { message: HOSTILE_TEXT }],
    ['the code of a rejection', { code: HOSTILE_TEXT }],
    ['the text for an input', { fields: { name: HOSTILE_TEXT } }],
  ])('is in no issue, for %s', async (_name, reason) => {
    const answer = reason instanceof Error ? reason : refusal(reason);
    const app = runApp(
      appOf(
        [
          text('count', '{{ $sources.orders.data.length }}'),
          input('name'),
          button('go', { on: { click: 'handlers.save' } }),
        ],
        { save: [{ effect: 'request', request: 'requests.orders.update' }] },
        {
          sources: { orders: { request: 'requests.orders.list', auto: true } },
          page: { uses: ['sources.orders'] },
        },
      ),
      {
        requests: { 'orders.list': { readOnly: true } },
        answers: { 'orders.list': [answer], 'orders.update': [answer] },
      },
    );
    app.page.send('go', 'click');
    await app.runtime.idle();

    // Both requests failed, so the runtime had two reasons to name the text.
    expect(app.calls).toHaveLength(2);
    expect(app.issues.map(({ code }) => code)).toContain('REQUEST_FAILED');
    expect(JSON.stringify(app.issues)).not.toContain(MARKER);
    expect(describeIssues(app.issues, { about: 'batch' })).not.toContain(MARKER);
  });

  it('is quoted in one line when it is the name of an input that the page does not have', async () => {
    const app = runApp(stepsApp(save, { body: [input('name')] }), {
      answers: { 'orders.update': [refusal({ fields: { [HOSTILE_TEXT]: 'Taken' } })] },
    });
    app.page.send('go', 'click');
    await app.runtime.idle();

    expect(app.issues.map(({ code }) => code)).toEqual(['INPUT_NOT_FOUND']);
    expectOneQuotedLine(app.issues);
  });

  it('is quoted in one line when it is a wrong name in the answer of a page body', async () => {
    const issues: DescribableIssue[] = [];
    const { runtime, form } = openPage([input('name'), button('send', { actionType: 'submit' })], {
      onIssue: (issue) => issues.push(issue),
      onSubmit: () => Promise.reject({ fields: { name: 'Taken', [HOSTILE_TEXT]: { a: 1 } } }),
    });
    runtime.start();
    form.submit();
    await runtime.idle();

    expect(issues.map(({ code }) => code)).toEqual(['REQUEST_FAILED']);
    expectOneQuotedLine(issues);
  });
});
