import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const LIBRARY_DIRECTORY = join(__dirname, '../../../..');
const TSX_CLI_PATH = createRequire(__filename).resolve('tsx/cli');
const TSCONFIG_PATH = join(LIBRARY_DIRECTORY, 'tsconfig.json');
const FIXTURE_PATH = join(LIBRARY_DIRECTORY, 'tools/time-zone-fixture.ts');

// The child process starts Node and compiles TypeScript.
const CHILD_PROCESS_TIMEOUT = 60_000;

/**
 * Runs the page of the fixture in a process with the time zone, and gives what it printed. The
 * number proves that the process has the zone, because an unknown name gives UTC.
 */
function pageIn(zone: string, minutesToUtc: number) {
  const child = spawnSync(
    process.execPath,
    [TSX_CLI_PATH, '--tsconfig', TSCONFIG_PATH, FIXTURE_PATH],
    {
      encoding: 'utf8',
      env: { ...process.env, TZ: zone },
      // spawnSync blocks the test worker, so the timeout of the test cannot stop the child.
      timeout: CHILD_PROCESS_TIMEOUT,
    },
  );
  expect(child.error).toBeUndefined();
  expect(child.status, child.stderr).toBe(0);
  const page = JSON.parse(child.stdout);
  expect(page.minutesToUtc).toBe(minutesToUtc);
  return page;
}

/** The values that are the same in every zone. */
const SAME_IN_EACH_ZONE = {
  secondDoubleHour: '2026-10-25T01:30:00Z',
  writtenAgain: '2026-10-25T03:30:00+02:00',
  westOfUtc: '2026-01-05T09:00:00-05:00',
  // The local year 10000 has five digits, so the form gets the text of the data.
  lastSecond: '9999-12-31T23:59:59Z',
  dateOnly: '2026-11-26',
  day: '2026-11-26',
  note: '2026-10-25T01:30:00Z',
  openStay: { start: '2026-11-26T09:00:00Z', end: null },
  visits: [{ at: '2026-10-25T01:30:00Z' }, { at: '2026-11-26T09:00:00Z' }],
};

/** The two ranges that the user did not change, in the order that the widget wrote. */
const UNCHANGED_SLOTS = [
  { start: '2026-11-26T09:00:00Z', end: '2026-11-26T10:00:00Z' },
  { start: '2026-10-25T01:30:00Z', end: '2026-10-25T05:00:00Z' },
];

describe('a date with a time', () => {
  it(
    'leaves with the zone of Madrid',
    () => {
      const { shown, localTexts, data } = pageIn('Europe/Madrid', -60);

      expect(shown).toBe('2026-10-25T02:30:00');
      expect(localTexts).toMatchObject({
        enteredWithNoZone: '2026-11-26T10:00:00',
        writtenAgain: '2026-10-25T02:30:00',
        westOfUtc: '2026-01-05T15:00:00',
        note: '2026-10-25T01:30:00Z',
        stay: { start: '2026-11-26T10:00:00', end: '2026-11-27T10:00:00' },
        visits: [{ at: '2026-10-25T02:30:00' }, { at: '2026-11-26T10:00:00' }],
      });
      expect(data).toEqual({
        ...SAME_IN_EACH_ZONE,
        typed: '2026-11-26T09:00:00.000Z',
        typedWithNoSeconds: '2026-11-26T09:00:00.000Z',
        // 02:30 does not exist in this night, so it is 03:30.
        missingHourOfMadrid: '2027-03-28T01:30:00.000Z',
        missingHourOfNewYork: '2027-03-14T01:30:00.000Z',
        // 02:30 comes two times in this night, and the first one counts.
        doubleHourOfMadrid: '2026-10-25T00:30:00.000Z',
        doubleHourOfNewYork: '2026-11-01T00:30:00.000Z',
        enteredWithNoZone: '2026-11-26T09:00:00.000Z',
        changed: '2026-07-01T10:00:00.000Z',
        nightInMarch: '2026-03-26T01:30:00.000Z',
        nightWithNoMidnight: '2026-03-28T22:30:00.000Z',
        stay: { start: '2026-11-26T09:00:00Z', end: '2026-11-28T09:00:00.000Z' },
        slots: [
          { start: '2026-07-01T06:00:00.000Z', end: '2026-07-01T07:00:00.000Z' },
          ...UNCHANGED_SLOTS,
        ],
      });
    },
    CHILD_PROCESS_TIMEOUT,
  );

  it(
    'leaves with the zone of New York',
    () => {
      const { shown, data } = pageIn('America/New_York', 300);

      expect(shown).toBe('2026-10-24T21:30:00');
      expect(data).toEqual({
        ...SAME_IN_EACH_ZONE,
        typed: '2026-11-26T15:00:00.000Z',
        typedWithNoSeconds: '2026-11-26T15:00:00.000Z',
        missingHourOfMadrid: '2027-03-28T06:30:00.000Z',
        // 02:30 does not exist in this night, so it is 03:30.
        missingHourOfNewYork: '2027-03-14T07:30:00.000Z',
        doubleHourOfMadrid: '2026-10-25T06:30:00.000Z',
        // 01:30 comes two times in this night, and the first one counts.
        doubleHourOfNewYork: '2026-11-01T05:30:00.000Z',
        enteredWithNoZone: '2026-11-26T15:00:00.000Z',
        changed: '2026-07-01T16:00:00.000Z',
        nightInMarch: '2026-03-26T06:30:00.000Z',
        nightWithNoMidnight: '2026-03-29T03:30:00.000Z',
        stay: { start: '2026-11-26T09:00:00Z', end: '2026-11-28T15:00:00.000Z' },
        slots: [
          { start: '2026-07-01T12:00:00.000Z', end: '2026-07-01T13:00:00.000Z' },
          ...UNCHANGED_SLOTS,
        ],
      });
    },
    CHILD_PROCESS_TIMEOUT,
  );

  it(
    'leaves with the zone of Kolkata, which has half an hour and no summer time',
    () => {
      const { shown, data } = pageIn('Asia/Kolkata', -330);

      expect(shown).toBe('2026-10-25T07:00:00');
      expect(data).toEqual({
        ...SAME_IN_EACH_ZONE,
        typed: '2026-11-26T04:30:00.000Z',
        typedWithNoSeconds: '2026-11-26T04:30:00.000Z',
        missingHourOfMadrid: '2027-03-27T21:00:00.000Z',
        missingHourOfNewYork: '2027-03-13T21:00:00.000Z',
        doubleHourOfMadrid: '2026-10-24T21:00:00.000Z',
        doubleHourOfNewYork: '2026-10-31T20:00:00.000Z',
        enteredWithNoZone: '2026-11-26T04:30:00.000Z',
        changed: '2026-07-01T06:30:00.000Z',
        nightInMarch: '2026-03-25T21:00:00.000Z',
        nightWithNoMidnight: '2026-03-28T18:00:00.000Z',
        stay: { start: '2026-11-26T09:00:00Z', end: '2026-11-28T04:30:00.000Z' },
        slots: [
          { start: '2026-07-01T02:30:00.000Z', end: '2026-07-01T03:30:00.000Z' },
          ...UNCHANGED_SLOTS,
        ],
      });
    },
    CHILD_PROCESS_TIMEOUT,
  );

  it(
    'keeps its day in Nuuk, where the clock leaves out the last hour of a day',
    () => {
      const { data } = pageIn('America/Nuuk', 120);

      expect(data).toMatchObject({
        ...SAME_IN_EACH_ZONE,
        // 23:30 does not exist in this night, so it is 00:30.
        nightWithNoMidnight: '2026-03-29T01:30:00.000Z',
        typed: '2026-11-26T12:00:00.000Z',
      });
    },
    CHILD_PROCESS_TIMEOUT,
  );
});
