import { beforeAll, describe, expect, it } from 'vitest';
import { appIssueCodes } from '../issues/app-issue.js';
import { withoutQuotedParts } from '../issues/quoted-parts.spec.utils.js';
import { describeIssues, LONGEST_MESSAGE } from './describe-issues.js';
import {
  issuesOfDocuments,
  issuesOfOperations,
  issuesOfRuntime,
  type RealIssue,
} from './every-issue.spec.utils.js';

/** Finds the start and the end of a message, because the middle of a long one is left out. */
const partsOfMessage = (message: string): string[] =>
  message.length <= LONGEST_MESSAGE ? [message] : [message.slice(0, 60), message.slice(-20)];

/** Checks the text of one real issue. */
function expectOneLine({ code, issue }: RealIssue): void {
  const text = describeIssues([issue]);
  const start = issue.severity === 'warning' ? '- Warning' : '- ';

  expect(text, code).toMatch(/^- [\x20-\x7E]+$/);
  expect(text.startsWith(start), code).toBe(true);
  for (const part of partsOfMessage(issue.message)) {
    expect(text, code).toContain(part);
  }
  // The code is for a program. The words of the message say the same to a model.
  expect(text, code).not.toContain(code);
  expect(withoutQuotedParts(text), code).not.toContain('"');
}

describe('the text of a real issue is one line with its message', () => {
  const ofRuntime: RealIssue[] = [];
  beforeAll(async () => {
    ofRuntime.push(...(await issuesOfRuntime()));
  });

  it('for each code of a document', () => {
    const realIssues = issuesOfDocuments();

    expect(realIssues.map(({ code }) => code)).toEqual([...appIssueCodes]);
    realIssues.forEach(expectOneLine);
  });

  it('for each code of a list of operations', () => {
    const realIssues = issuesOfOperations();

    expect(realIssues).toHaveLength(7);
    realIssues.forEach(expectOneLine);
  });

  it('for each code of a running app', () => {
    expect(ofRuntime).toHaveLength(23);
    // At least one of them is a warning, so the check of the first word reads both forms.
    expect(new Set(ofRuntime.map(({ issue }) => issue.severity)).size).toBe(2);
    ofRuntime.forEach(expectOneLine);
  });

  it('for all issues together, up to the limit of the lines', () => {
    const all = [...issuesOfDocuments(), ...issuesOfOperations(), ...ofRuntime];
    const lines = describeIssues(all.map(({ issue }) => issue)).split('\n');

    expect(all).toHaveLength(60);
    expect(lines).toHaveLength(21);
    // The issue `TOO_MANY_ISSUES` is the other one, because its message is in the last line.
    expect(lines.at(-1)).toContain('This text leaves out 39 more lines.');
    expect(lines.at(-1)).toContain('A list ends at 100 issues');
  });
});
