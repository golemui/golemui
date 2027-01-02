import { afterEach, describe, expect, it, vi } from 'vitest';
import { isFormattedColumn, pickableRows, tableCellClass, tableCellText } from './table';

describe('table helpers', () => {
  it('shows text cells, booleans and numbers in a text column as they are', () => {
    expect(tableCellText('A-1042', {}, 'en-US')).toBe('A-1042');
    expect(tableCellText(1280.5, { type: 'text' }, 'en-US')).toBe('1280.5');
    expect(tableCellText(true, {}, 'en-US')).toBe('true');
  });

  it('shows an empty cell for null and for a missing value', () => {
    expect(tableCellText(null, { type: 'number' }, 'en-US')).toBe('');
    expect(tableCellText(undefined, {}, 'en-US')).toBe('');
  });

  it('formats a number column in the form language, numeric strings included', () => {
    expect(tableCellText(1280.5, { type: 'number' }, 'en-US')).toBe('1,280.5');
    expect(tableCellText(1280.5, { type: 'number' }, 'de-DE')).toBe('1.280,5');
    expect(tableCellText('310', { type: 'number' }, 'en-US')).toBe('310');
  });

  it('formats a date column in the form language, a bare date on its own day', () => {
    expect(tableCellText('2026-11-20', { type: 'date' }, 'en-US')).toBe('Nov 20, 2026');
    expect(tableCellText('2026-01-01', { type: 'date' }, 'es-ES')).toBe('1 ene 2026');
  });

  it('shows a value that does not parse as it is', () => {
    expect(tableCellText('soon', { type: 'date' }, 'en-US')).toBe('soon');
    expect(tableCellText('n/a', { type: 'number' }, 'en-US')).toBe('n/a');
    expect(tableCellText(false, { type: 'number' }, 'en-US')).toBe('false');
  });

  it('falls back to English for a language Intl does not know, and for none', () => {
    expect(tableCellText(1280.5, { type: 'number' }, 'not a locale')).toBe('1,280.5');
    expect(tableCellText(1280.5, { type: 'number' }, undefined)).toBe('1,280.5');
    expect(tableCellText('2026-11-20', { type: 'date' }, 'not a locale')).toBe('Nov 20, 2026');
    expect(tableCellText('2026-11-20T09:30:00', { type: 'dateTime' }, 'not a locale')).toBe(
      'Nov 20, 2026, 9:30 AM',
    );
  });

  it('says which columns show a text that a server can write in another way', () => {
    expect(isFormattedColumn({ type: 'number' })).toBe(true);
    expect(isFormattedColumn({ type: 'date' })).toBe(true);
    expect(isFormattedColumn({ type: 'dateTime' })).toBe(true);
    expect(isFormattedColumn({ type: 'text' })).toBe(false);
    expect(isFormattedColumn({})).toBe(false);
  });

  it('aligns by the column, and a number column at the end unless it says otherwise', () => {
    expect(tableCellClass({})).toBeUndefined();
    expect(tableCellClass({ align: 'center' })).toBe('gui-table__cell--center');
    expect(tableCellClass({ type: 'number' })).toBe('gui-table__cell--end');
    expect(tableCellClass({ type: 'number', align: 'start' })).toBeUndefined();
  });

  it('lets the user pick a row only when `on` has a click, also one for a state', () => {
    const rows = [{ id: 'A-1042' }];

    expect(pickableRows({ click: 'openOrder' }, rows)).toBe(rows);
    expect(pickableRows({ 'click.editing': 'openOrder' }, rows)).toBe(rows);
    expect(pickableRows({}, rows)).toBeUndefined();
    expect(pickableRows(undefined, rows)).toBeUndefined();
  });
});

describe('the text of a dateTime column', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  /** The text of a cell in a browser of a time zone. A new module has no formatter of another zone. */
  async function textIn(
    timeZone: string,
    value: string | number | boolean | null | undefined,
    { type = 'dateTime' as 'date' | 'dateTime', lang = 'en-US' } = {},
  ) {
    vi.stubEnv('TZ', timeZone);
    vi.resetModules();
    const table = await import('./table');
    return table.tableCellText(value, { type }, lang);
  }

  it('shows a moment in the time zone of the browser and in the language of the form', async () => {
    const moment = '2026-01-07T09:30:00.000Z';

    expect(await textIn('Europe/Madrid', moment)).toBe('Jan 7, 2026, 10:30 AM');
    expect(await textIn('America/New_York', moment)).toBe('Jan 7, 2026, 4:30 AM');
    expect(await textIn('Europe/Madrid', moment, { lang: 'es-ES' })).toBe('7 ene 2026, 10:30');
    expect(await textIn('Europe/Madrid', '2026-01-07T09:30:00+05:30')).toBe('Jan 7, 2026, 5:00 AM');
  });

  it('shows the day of the time zone, which can be another one than in the value', async () => {
    expect(await textIn('America/New_York', '2026-01-07T02:30:00Z')).toBe('Jan 6, 2026, 9:30 PM');
    expect(await textIn('Asia/Tokyo', '2026-12-31T20:00:00Z')).toBe('Jan 1, 2027, 5:00 AM');
  });

  it('shows a value with no zone as it is written, in each time zone', async () => {
    for (const timeZone of ['UTC', 'Europe/Madrid', 'America/New_York', 'Asia/Tokyo']) {
      expect(await textIn(timeZone, '2026-01-07T09:30:00'), timeZone).toBe('Jan 7, 2026, 9:30 AM');
      expect(await textIn(timeZone, '2026-01-07T09:30'), timeZone).toBe('Jan 7, 2026, 9:30 AM');
    }
    // This hour does not exist in Madrid, because the clock goes from 2:00 to 3:00.
    expect(await textIn('Europe/Madrid', '2026-03-29T02:30:00')).toBe('Mar 29, 2026, 2:30 AM');
  });

  it.each([
    '2026-01-07T09:30Z',
    '2026-01-07T09:30:00.123456789Z',
    '2026-01-07T09:30:00.123456+00:00',
    '2026-01-07T09:30:00.000+0000',
    '2026-01-07T09:30:00+00',
    '2026-01-07T04:00:00-0530',
    '2026-01-07t09:30:00z',
    '2026-01-07 09:30:00Z',
    '2026-01-07 09:30:00.123456+00:00',
    '2026-01-07 09:30:00.123456+00',
  ])('reads each form of a time with a zone that a server sends: %s', async (value) => {
    expect(await textIn('Europe/Madrid', value)).toBe('Jan 7, 2026, 10:30 AM');
  });

  it('shows both hours when a clock change repeats an hour', async () => {
    expect(await textIn('Europe/Madrid', '2026-10-25T00:30:00Z')).toBe('Oct 25, 2026, 2:30 AM');
    expect(await textIn('Europe/Madrid', '2026-10-25T01:30:00Z')).toBe('Oct 25, 2026, 2:30 AM');
    expect(await textIn('Europe/Madrid', '2026-03-29T01:30:00Z')).toBe('Mar 29, 2026, 3:30 AM');
  });

  it('shows the first and the last day that a database has', async () => {
    expect(await textIn('UTC', '0001-01-01T00:00:00Z')).toBe('Jan 1, 1, 12:00 AM');
    expect(await textIn('UTC', '1890-01-07T09:30:00Z')).toBe('Jan 7, 1890, 9:30 AM');
    expect(await textIn('UTC', '9999-12-31T23:59:59.9999999Z')).toBe('Dec 31, 9999, 11:59 PM');
  });

  it('uses the calendar and the digits of the language', async () => {
    const moment = '2026-01-07T21:30:00Z';

    expect(await textIn('UTC', moment, { lang: 'th-TH' })).toContain('2569');
    expect(await textIn('UTC', moment, { lang: 'fa-IR' })).toMatch(/\p{Script=Arabic}/u);
    expect(await textIn('UTC', moment, { lang: 'he-IL' })).toContain('21:30');
  });

  it('shows only the day of a value with no time', async () => {
    expect(await textIn('America/New_York', '2026-01-07')).toBe('Jan 7, 2026');
  });

  it('shows no seconds, and does not round them', async () => {
    expect(await textIn('UTC', '2026-01-07T09:30:59Z')).toBe('Jan 7, 2026, 9:30 AM');
    expect(await textIn('UTC', '2026-01-07T09:30:59.999Z')).toBe('Jan 7, 2026, 9:30 AM');
    expect(await textIn('UTC', '2026-01-07T09:30:59.123456Z')).toBe('Jan 7, 2026, 9:30 AM');
  });

  it('gives no fraction of a second to the engine, because Safari rounds it up', async () => {
    const texts: unknown[] = [];
    vi.stubGlobal(
      'Date',
      class extends Date {
        constructor(value: string) {
          super(value);
          texts.push(value);
        }
      },
    );

    expect(await textIn('UTC', '9999-12-31T23:59:59.9999999')).toBe('Dec 31, 9999, 11:59 PM');
    expect(texts).toContain('9999-12-31T23:59:59Z');
    expect(texts.join(' ')).not.toContain('.');
  });

  it('shows an empty cell for an empty value', async () => {
    expect(await textIn('UTC', null)).toBe('');
    expect(await textIn('UTC', undefined)).toBe('');
    expect(await textIn('UTC', '')).toBe('');
  });

  // Some engines read `Order 5` as a day of the year 2001. The number says no unit, and a text with a
  // space often comes from a database that has its times in UTC and does not say so.
  it.each([
    'soon',
    'Order 5',
    '5',
    '2026',
    '09:30',
    '2026-01-07 09:30:00',
    '2026-13-01T09:30:00Z',
    // Some engines read this day as March 2.
    '2026-02-30',
    '2026-02-30T09:30:00Z',
    '2026-02-30T09:30:00',
    '2026-01-07T25:00:00Z',
    '2026-01-07T09:30:00Z today',
    1767778200000,
    true,
  ])('shows a value that is no time as it is: %s', async (value) => {
    expect(await textIn('UTC', value)).toBe(String(value));
  });

  it('keeps the text of a date column, which has only the day', async () => {
    const type = 'date';

    expect(await textIn('UTC', '2026-01-07T02:30:00Z', { type })).toBe('Jan 7, 2026');
    expect(await textIn('America/New_York', '2026-01-07T02:30:00Z', { type })).toBe('Jan 6, 2026');
    expect(await textIn('America/New_York', '2026-01-07', { type })).toBe('Jan 7, 2026');
  });
});
