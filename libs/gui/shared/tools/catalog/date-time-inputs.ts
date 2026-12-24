import type { AppCatalogEntry } from '@golemui/apps';
import type { WidgetList } from './build-catalog';

/** The key `dateTime` of a catalog entry, by widget type. */
export type DateTimeTable = {
  readonly [widgetType: string]: NonNullable<AppCatalogEntry['dateTime']>;
};

/**
 * The gui inputs whose value is a date with a time. A schema file does not mark such a value, and
 * its text has the same shape as the one of a plain text input. So this table names the inputs.
 */
export const guiDateTimeTable: DateTimeTable = {
  dateTimeCalendar: 'value',
  dateTimeInput: 'value',
  dateTimePicker: 'value',
  rangeDateTimeCalendar: 'range',
  rangeDateTimeInput: 'range',
  rangeDateTimePicker: 'range',
  multiRangeDateTimeCalendar: 'ranges',
  multiRangeDateTimeInput: 'ranges',
  multiRangeDateTimePicker: 'ranges',
};

/**
 * Stops when the table and the inputs do not agree. A new date-time input that is not in the table
 * would send its value with no time zone, and nobody would get a message.
 *
 * @param widgetLists - The widget types of each kind.
 * @param table - The inputs whose value is a date with a time.
 */
export function checkDateTimeTypes(widgetLists: readonly WidgetList[], table: DateTimeTable): void {
  const inputs = widgetLists.flatMap(({ kind, types }) => (kind === 'input' ? types : []));
  for (const widgetType of Object.keys(table)) {
    if (!inputs.includes(widgetType)) {
      throw new Error(
        `The table of the date-time inputs names "${widgetType}", which is no input.`,
      );
    }
  }
  for (const widgetType of inputs) {
    if (/datetime/i.test(widgetType) && !Object.hasOwn(table, widgetType)) {
      throw new Error(
        `The name of the input "${widgetType}" says that its value is a date with a time, but the ` +
          'table in tools/catalog/date-time-inputs.ts does not name it. Add it to the table.',
      );
    }
  }
}

/**
 * Gives the key `dateTime` of a catalog entry.
 *
 * @param widgetType - The widget type.
 * @param table - The inputs whose value is a date with a time.
 * @returns An object with the key, or an empty one for a type that the table does not name.
 */
export function dateTimeOf(
  widgetType: string,
  table: DateTimeTable,
): Pick<AppCatalogEntry, 'dateTime'> {
  return Object.hasOwn(table, widgetType) ? { dateTime: table[widgetType] } : {};
}
