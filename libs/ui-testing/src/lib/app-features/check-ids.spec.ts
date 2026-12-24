import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { SHARED_CHECKS, type SuiteName } from './check-ids';

const SUITES: readonly SuiteName[] = ['page-body', 'page-errors', 'several-runtimes'];

const textOf = (suite: SuiteName) => readFileSync(join(__dirname, `${suite}.cy.ts`), 'utf8');

/** Finds each call of `it` whose title is a text in the code, also one with `${}` in it. */
const titlesOf = (suite: SuiteName): string[] =>
  [...textOf(suite).matchAll(/\bit\(\s*(['"`])((?:\\[^]|(?!\1)[^])*)\1/g)].map(
    ([, , title]) => title,
  );

const idOf = (title: string): string | undefined => /^\[([^\]\s]+)\] \S/.exec(title)?.[1];

/** One text such as `page-body: equal-maps` for each title. */
const placesOfTitles = () =>
  SUITES.flatMap((suite) => titlesOf(suite).map((title) => `${suite}: ${idOf(title)}`)).sort();

describe('The ids of the shared checks', () => {
  it('has each id one time in the list', () => {
    const ids = SHARED_CHECKS.map(({ id }) => id);

    expect(ids).toHaveLength(45);
    expect([...new Set(ids)]).toEqual(ids);
    expect(SHARED_CHECKS.filter(({ state }) => state === 'waits')).toHaveLength(25);
  });

  it.each(SUITES)('starts each title of the suite %s with an id', (suite) => {
    const titles = titlesOf(suite);

    // A call of `it` with another first argument has no title that this spec can read.
    expect(textOf(suite).match(/\b(?:it|specify)\(/g)).toHaveLength(titles.length);
    expect(titles.filter((title) => idOf(title) === undefined)).toEqual([]);
  });

  it.each(SUITES)('has no test in the suite %s that is skipped or runs alone', (suite) => {
    expect(textOf(suite).match(/\b(?:describe|context|it|specify)\.\w+/g)).toBeNull();
    expect(textOf(suite).match(/\bx(?:describe|context|it|specify)\b/g)).toBeNull();
  });

  it('has one title for each check that runs, in each suite that the list names', () => {
    const placesOfList = SHARED_CHECKS.flatMap((check) =>
      check.state === 'run' ? check.suites.map((suite) => `${suite}: ${check.id}`) : [],
    ).sort();

    expect(placesOfTitles()).toEqual(placesOfList);
  });
});
