/**
 * @internal Used by the framework table widgets, not part of the end-user public API.
 *
 * How the four adapters show a table's cells: the text of each cell, formatted in the form's
 * language, and the class that aligns it in `gui-table`.
 */
import type { TableCell, TableColumn, TableRow } from '../widget.props.js';

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
/**
 * An ISO day, a time after `T` or a space, and the zone: `Z`, or the hours and minutes of an offset.
 * The fraction of a second is in no group, because Safari rounds `.9999999` up to the next second.
 */
const ISO_DATE_TIME =
  /^(\d{4}-\d{2}-\d{2})(?:([T ])(\d{2}:\d{2}(?::\d{2})?)(?:\.\d+)?(?:(Z)|([+-]\d{2})(?::?(\d{2}))?)?)?$/i;

const numberFormats = new Map<string, Intl.NumberFormat>();

/** A formatter for a language, cached, or one for `en` when the language isn't valid. */
function cached<F>(cache: Map<string, F>, lang: string, create: (lang: string) => F): F {
  let format = cache.get(lang);
  if (!format) {
    try {
      format = create(lang);
    } catch {
      format = create('en');
    }
    cache.set(lang, format);
  }
  return format;
}

/** Makes a function that formats a date in a language. It keeps the formatter of each language. */
function dateFormatter(options: Intl.DateTimeFormatOptions): (date: Date, lang: string) => string {
  const formats = new Map<string, Intl.DateTimeFormat>();
  return (date, lang) =>
    cached(formats, lang, (language) => new Intl.DateTimeFormat(language, options)).format(date);
}

// A text with no zone is read and shown in UTC, so no time zone and no clock change moves it.
const showCalendarDay = dateFormatter({ dateStyle: 'medium', timeZone: 'UTC' });
const showWrittenTime = dateFormatter({ dateStyle: 'medium', timeStyle: 'short', timeZone: 'UTC' });
const showDay = dateFormatter({ dateStyle: 'medium' });
const showMoment = dateFormatter({ dateStyle: 'medium', timeStyle: 'short' });

function formatNumber(value: TableCell, lang: string): string | undefined {
  const number =
    typeof value === 'number'
      ? value
      : typeof value === 'string' && value.trim() !== ''
        ? Number(value)
        : NaN;
  if (!Number.isFinite(number)) return undefined;
  return cached(numberFormats, lang, (l) => new Intl.NumberFormat(l)).format(number);
}

function formatDate(value: TableCell, lang: string): string | undefined {
  if (typeof value !== 'string') {
    return undefined;
  }
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return undefined;
  }
  return ISO_DATE.test(value) ? showCalendarDay(date, lang) : showDay(date, lang);
}

function formatDateTime(value: TableCell, lang: string): string | undefined {
  if (typeof value !== 'string') {
    return undefined;
  }
  // `new Date` also reads other texts, such as `Order 5`, and each browser reads other ones.
  const parts = ISO_DATE_TIME.exec(value);
  if (parts === null || !isDayOfCalendar(parts[1])) {
    return undefined;
  }
  const [, day, separator, time, utc, offsetHours, offsetMinutes = '00'] = parts;
  if (time === undefined) {
    return showCalendarDay(new Date(day), lang);
  }
  const hasZone = utc !== undefined || offsetHours !== undefined;
  // Databases often write a UTC time with a space, and the text does not say that it is UTC.
  if (separator === ' ' && !hasZone) {
    return undefined;
  }
  const zone = offsetHours === undefined ? 'Z' : `${offsetHours}:${offsetMinutes}`;
  const date = new Date(`${day}T${time}${zone}`);
  if (Number.isNaN(date.getTime())) {
    return undefined;
  }
  return hasZone ? showMoment(date, lang) : showWrittenTime(date, lang);
}

/** Some engines read `2026-02-30` as March 2, and other ones refuse it. */
function isDayOfCalendar(day: string): boolean {
  return new Date(day).getUTCDate() === Number(day.slice(-2));
}

/**
 * Whether the cells of a column show a formatted text: a number, a day, or a day with a time. The
 * text of a server can differ from the text of the browser, because the server has another time
 * zone or other language data.
 *
 * @param column - The column, for its type.
 * @returns False for a column that shows its values as they are.
 */
export function isFormattedColumn({ type }: Pick<TableColumn, 'type'>): boolean {
  return type !== undefined && type !== 'text';
}

/**
 * The text of a cell: a number, a date or a date with a time formatted in the form's language, for
 * a column of that type, and any other value as it is. A moment is shown in the time zone of the
 * browser. An empty cell (`null` or missing) is an empty string.
 *
 * @param value - The row's value under the column's key.
 * @param column - The column, for its type.
 * @param lang - The form's language, such as `en-US`.
 * @example
 * tableCellText(1280.5, { key: 'total', label: 'Total', type: 'number' }, 'de-DE'); // '1.280,5'
 */
export function tableCellText(
  value: TableCell | undefined,
  column: Pick<TableColumn, 'type'>,
  lang: string | undefined,
): string {
  if (value === null || value === undefined) return '';
  const language = lang || 'en';
  const formatted =
    column.type === 'number'
      ? formatNumber(value, language)
      : column.type === 'date'
        ? formatDate(value, language)
        : column.type === 'dateTime'
          ? formatDateTime(value, language)
          : undefined;
  return formatted ?? String(value);
}

/**
 * The class that aligns a column's cells in `gui-table`: its `align`, or `end` for a number
 * column without one. Undefined leaves the cell at the start.
 */
export function tableCellClass(column: Pick<TableColumn, 'align' | 'type'>): string | undefined {
  const align = column.align ?? (column.type === 'number' ? 'end' : undefined);
  return align && align !== 'start' ? `gui-table__cell--${align}` : undefined;
}

/**
 * The rows that `gui-table` lets the user pick: all of them when `on` has a `click`, with or
 * without a state, and none otherwise. A table that sends nothing gets no tab stop.
 *
 * @param on - The `on` of the widget, from the definition: a computed display has none.
 * @param rows - The computed rows of the table.
 */
export function pickableRows(
  on: object | undefined,
  rows: TableRow[] | undefined,
): TableRow[] | undefined {
  const sendsClick = Object.keys(on ?? {}).some((key) => key.split('.')[0] === 'click');
  return sendsClick ? rows : undefined;
}
