const DATE_AND_TIME = String.raw`(\d{4})-(\d{2})-(\d{2})[Tt ](\d{2}):(\d{2})(?::(\d{2})(?:\.(\d+))?)?`;
const LOCAL_TIME = new RegExp(`^${DATE_AND_TIME}$`);
/** Some databases write a zone with no minutes, such as `+02`, and a space in place of the `T`. */
const TIME_WITH_ZONE = new RegExp(
  String.raw`^${DATE_AND_TIME}(?:([Zz])|([+-])(\d{2})(?::?(\d{2}))?)$`,
);
const MILLISECONDS_IN_A_MINUTE = 60_000;
/** Both forms of a time have four digits for the year. */
const LAST_YEAR = 9999;

type TimeParts = {
  year: number;
  /** From 0, as in a `Date`. */
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
  millisecond: number;
};

/** Reads the parts, or gives `undefined` for a day or an hour that no calendar has. */
function partsOf(match: RegExpExecArray): TimeParts | undefined {
  const [year, month, day, hour, minute, second] = match
    .slice(1, 7)
    .map((digits) => (digits === undefined ? 0 : Number(digits)));
  const millisecond = Number((match[7] ?? '').slice(0, 3).padEnd(3, '0'));
  const lastDay = daysOfMonth(year, month);
  const isInCalendar =
    lastDay !== undefined && day >= 1 && day <= lastDay && hour < 24 && minute < 60 && second < 60;
  return isInCalendar
    ? { year, month: month - 1, day, hour, minute, second, millisecond }
    : undefined;
}

function daysOfMonth(year: number, month: number): number | undefined {
  if (month < 1 || month > 12) {
    return undefined;
  }
  const isLeapYear = (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
  return [31, isLeapYear ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][month - 1];
}

/**
 * Adds the time zone of the process to a local time.
 *
 * @param text - A text such as `2026-11-26T10:00:00`.
 * @returns The same moment in UTC, such as `2026-11-26T09:00:00.000Z` in Madrid. An hour that does
 * not exist goes forward, and of an hour that exists two times the first one counts. Each other
 * text stays as it is, also a date with no time, and a time whose year in UTC is after 9999.
 */
export function withTimeZone(text: string): string {
  const match = LOCAL_TIME.exec(text);
  const parts = match === null ? undefined : partsOf(match);
  if (parts === undefined) {
    return text;
  }
  const { year, month, day, hour, minute, second, millisecond } = parts;
  // The constructor reads a year below 100 as a year of the 20th century. The hour 12 exists on
  // each day, so the day stays the same until the last line writes the hour.
  const moment = new Date(2000, 0, 1, 12);
  moment.setFullYear(year, month, day);
  moment.setHours(hour, minute, second, millisecond);
  return moment.getUTCFullYear() > LAST_YEAR || moment.getUTCFullYear() < 0
    ? text
    : moment.toISOString();
}

function twoDigits(value: number): string {
  return String(value).padStart(2, '0');
}

/**
 * Gives the local time for a time with a zone, in the form that the date-time inputs write.
 *
 * @param text - A text such as `2026-11-26T09:00:00.000Z` or `2026-11-26T10:00:00+01:00`.
 * @returns The local time, such as `2026-11-26T10:00:00` in Madrid. `undefined` for each other
 * text, also for a local time, and for a time whose local year is after 9999.
 */
export function localTimeOf(text: string): string | undefined {
  const match = TIME_WITH_ZONE.exec(text);
  const parts = match === null ? undefined : partsOf(match);
  if (match === null || parts === undefined) {
    return undefined;
  }
  const [sign, hours, minutes = '0'] = match.slice(9);
  const minutesFromUtc =
    sign === undefined ? 0 : (sign === '-' ? -1 : 1) * (Number(hours) * 60 + Number(minutes));
  const moment = new Date(0);
  moment.setUTCFullYear(parts.year, parts.month, parts.day);
  moment.setUTCHours(parts.hour, parts.minute, parts.second, parts.millisecond);
  moment.setTime(moment.getTime() - minutesFromUtc * MILLISECONDS_IN_A_MINUTE);
  if (moment.getFullYear() > LAST_YEAR || moment.getFullYear() < 0) {
    return undefined;
  }
  const date = [
    String(moment.getFullYear()).padStart(4, '0'),
    twoDigits(moment.getMonth() + 1),
    twoDigits(moment.getDate()),
  ];
  const time = [moment.getHours(), moment.getMinutes(), moment.getSeconds()].map(twoDigits);
  return `${date.join('-')}T${time.join(':')}`;
}

/**
 * Says if two local times are the same moment, because an input can write the seconds or leave
 * them out.
 *
 * @param first - A local time, or any other text.
 * @param second - The text to compare it with.
 * @returns `true` for the same moment. Two other texts must be equal.
 */
export function isSameLocalTime(first: string, second: string): boolean {
  return first === second || localTimeKey(first) === localTimeKey(second);
}

/**
 * Gives one text for all forms of a local time.
 *
 * @param text - A local time, or any other text.
 * @returns The same text for `2026-11-26T10:00` and `2026-11-26T10:00:00`. Each other text stays as
 * it is.
 */
export function localTimeKey(text: string): string {
  const match = LOCAL_TIME.exec(text);
  const parts = match === null ? undefined : partsOf(match);
  return parts === undefined ? text : JSON.stringify(parts);
}
