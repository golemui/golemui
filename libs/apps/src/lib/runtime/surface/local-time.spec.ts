import { describe, expect, it } from 'vitest';
import { isSameLocalTime, localTimeOf, withTimeZone } from './local-time.js';

// The time zone of the process is another one on each computer. So a spec here compares with a
// `Date` of the process, or it asks only if the text is a time. `time-zones.spec.ts` has the zones.
const twoDigits = (value: number) => String(value).padStart(2, '0');

/** Each date of a year that has a month from 1 to 12 and a day from 1 to 31. */
function writtenDays(year: number): { text: string; isInCalendar: boolean }[] {
  return Array.from({ length: 12 * 31 }, (_item, index) => {
    const month = Math.floor(index / 31);
    const day = (index % 31) + 1;
    return {
      text: `${year}-${twoDigits(month + 1)}-${twoDigits(day)}`,
      isInCalendar: new Date(Date.UTC(year, month, day)).getUTCMonth() === month,
    };
  });
}

describe('localTimeOf', () => {
  it.each([1900, 2000, 2023, 2024, 2100])('takes each day of the year %i and no other', (year) => {
    const days = writtenDays(year);

    const taken = days.filter(({ text }) => localTimeOf(`${text}T12:00:00Z`) !== undefined);

    expect(taken).toEqual(days.filter(({ isInCalendar }) => isInCalendar));
  });

  it.each(['2026-12-01T00:00:00Z', '2026-01-01T23:00:00Z', '2026-01-01T00:59:59Z'])(
    'takes %s, the last value of a part',
    (text) => {
      expect(localTimeOf(text)).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}$/);
    },
  );

  it.each([
    '2026-00-10T00:00:00Z',
    '2026-13-10T00:00:00Z',
    '2026-01-00T00:00:00Z',
    '2026-01-32T00:00:00Z',
    '2026-01-01T24:00:00Z',
    '2026-01-01T00:60:00Z',
    '2026-01-01T00:00:60Z',
  ])('gives nothing for %s, which no calendar and no clock has', (text) => {
    expect(localTimeOf(text)).toBeUndefined();
    const withNoZone = text.slice(0, -1);
    expect(withTimeZone(withNoZone)).toBe(withNoZone);
  });

  it('writes a year before 1000 with four digits', () => {
    expect(localTimeOf('0999-05-05T12:00:00Z')).toMatch(/^0999-05-0\dT/);
  });
});

describe('withTimeZone', () => {
  it.each([
    ['', 0],
    ['.5', 500],
    ['.05', 50],
    ['.123456', 123],
  ])('keeps the milliseconds of a time that ends in "07%s"', (fraction, milliseconds) => {
    const moment = new Date(2026, 0, 1, 9, 0, 7, milliseconds);

    expect(withTimeZone(`2026-01-01T09:00:07${fraction}`)).toBe(moment.toISOString());
  });
});

describe('isSameLocalTime', () => {
  it.each([
    ['2026-01-01T10:00', '2026-01-01T10:00:00.000', true],
    ['2026-01-01T10:00:00.1', '2026-01-01T10:00:00.100', true],
    ['2026-01-01T10:00:00.1', '2026-01-01T10:00:00.2', false],
    ['tomorrow', 'tomorrow', true],
    ['tomorrow', 'today', false],
  ])('compares %s with %s', (first, second, expected) => {
    expect(isSameLocalTime(first, second)).toBe(expected);
  });
});
