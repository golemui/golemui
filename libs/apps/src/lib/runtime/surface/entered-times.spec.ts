import { describe, expect, it } from 'vitest';
import { openSurface } from '../testing/open-surface.js';
import { input, type Json, repeater } from '../testing/widgets.js';
import { localTimeOf } from './local-time.js';

// Two texts for one moment, so the local text is the same one in each time zone.
const NINE = '2026-01-01T09:00:00+05:00';
const NINE_IN_CAIRO = '2026-01-01T06:00:00+02:00';
const ELEVEN = '2026-01-01T11:00:00+05:00';
const ELEVEN_IN_CAIRO = '2026-01-01T08:00:00+02:00';
const FEBRUARY = '2026-02-01T09:00:00+05:00';
const FEBRUARY_END = '2026-02-01T11:00:00+05:00';

const local = (time: string) => localTimeOf(time) as string;
const picker = (path: string) => input(path, { type: 'dateTimePicker' });

/** Writes a value as a widget does. */
function write(surface: Json, path: string, data: Json, rowChange?: Json) {
  const payload = { path, data, ...(rowChange === undefined ? {} : { rowChange }) };
  surface.store.dispatch({ type: 'SET_WIDGET_DATA', payload });
}

describe('a value that is no text', () => {
  it.each([
    ['dateTimePicker', 1_795_000_000_000],
    ['dateTimePicker', { year: 2026 }],
    ['rangePicker', { start: 5, end: 7 }],
    ['rangesPicker', [{ start: 5, end: 7 }]],
  ])('of a %s stays as it is', (type, value) => {
    const { surface } = openSurface([input('at', { type })], { data: { at: value } });

    expect(surface.data()).toEqual({ at: value });
  });
});

describe('the text of a time in a list of ranges', () => {
  const open = (slots: Json) =>
    openSurface([input('slots', { type: 'rangesPicker' })], { data: { slots } }).surface;
  const slotsOf = (surface: Json) => surface.data().slots;

  it.each([
    ['a range with only a start', [{ start: NINE }], [{ start: NINE, end: null }]],
    ['a range with only an end', [{ end: ELEVEN }], [{ start: null, end: ELEVEN }]],
    [
      'an empty range beside a full one',
      [{ start: NINE, end: ELEVEN }, {}],
      [
        { start: NINE, end: ELEVEN },
        { start: null, end: null },
      ],
    ],
    [
      'a range with one more key',
      [{ start: NINE, end: ELEVEN, note: 'x' }],
      [{ start: NINE, end: ELEVEN, note: 'x' }],
    ],
    ['an entry that is no range', [null, 'x'], [null, 'x']],
  ])('stays for %s', (_name, entered, expected) => {
    expect(slotsOf(open(entered))).toEqual(expected);
  });

  it('stays with its range when two ranges have the same local times', () => {
    const slots = [
      { start: NINE, end: ELEVEN },
      { start: NINE_IN_CAIRO, end: ELEVEN_IN_CAIRO },
    ];

    expect(slotsOf(open(slots))).toEqual(slots);
  });

  it.each([null, '', undefined])(
    'stays with the range whose empty end is %j, and not with a full range of the same start',
    (end) => {
      const surface = open([
        { start: NINE, end: ELEVEN },
        { start: NINE_IN_CAIRO, end: null },
      ]);

      write(surface, 'slots', [{ start: local(NINE), end }]);

      expect(slotsOf(surface)).toEqual([{ start: NINE_IN_CAIRO, end: null }]);
    },
  );

  it('stays with a full range, and not with a range of the same start and no end', () => {
    const surface = open([
      { start: NINE, end: null },
      { start: NINE_IN_CAIRO, end: ELEVEN },
    ]);

    write(surface, 'slots', [{ start: local(NINE), end: local(ELEVEN) }]);

    expect(slotsOf(surface)).toEqual([{ start: NINE_IN_CAIRO, end: ELEVEN }]);
  });

  it('stays with the range that is left of two with the same start and another end', () => {
    const surface = open([
      { start: NINE, end: ELEVEN },
      { start: NINE_IN_CAIRO, end: FEBRUARY },
    ]);

    write(surface, 'slots', [{ start: local(NINE), end: local(FEBRUARY) }]);

    expect(slotsOf(surface)).toEqual([{ start: NINE_IN_CAIRO, end: FEBRUARY }]);
  });

  it('is not taken by a range that the user changed completely', () => {
    const surface = open([
      { start: NINE, end: ELEVEN },
      { start: FEBRUARY, end: FEBRUARY_END },
    ]);

    write(surface, 'slots', [
      { start: '2026-03-01T01:00:00', end: '2026-03-01T02:00:00' },
      { start: local(NINE), end: '2026-03-01T03:00:00' },
    ]);

    expect(slotsOf(surface)[1].start).toBe(NINE);
  });
});

describe('the text of a time in a repeater', () => {
  const VISITS = repeater('visits', [picker('visits.items.at')]);
  const visitsOf = (surface: Json) => surface.store.getState().data.visits;
  const removed = (index: number) => ({ type: 'removed', index });

  it('stays for an input outside the repeater when a row goes', () => {
    const { surface } = openSurface([picker('since'), VISITS], {
      data: { since: NINE, visits: [{ at: NINE }, { at: ELEVEN }] },
    });

    write(surface, 'visits', visitsOf(surface).slice(1), removed(0));

    expect(surface.data()).toEqual({ since: NINE, visits: [{ at: ELEVEN }] });
  });

  it('goes with the last row, so a new row with the same time has the text of the browser', () => {
    const { surface } = openSurface([VISITS], {
      data: { visits: [{ at: NINE }, { at: ELEVEN }] },
    });

    write(surface, 'visits', visitsOf(surface).slice(0, 1), removed(1));
    expect(surface.data()).toEqual({ visits: [{ at: NINE }] });

    write(surface, 'visits', [...visitsOf(surface), { at: local(ELEVEN) }]);
    expect(surface.data()).toEqual({
      visits: [{ at: NINE }, { at: new Date(ELEVEN).toISOString() }],
    });
  });

  it('does not go to the row that takes the place of a removed row', () => {
    const { surface } = openSurface([VISITS], { data: { visits: [{ at: NINE }, {}] } });

    write(surface, 'visits', visitsOf(surface).slice(1), removed(0));
    write(surface, 'visits', [{ at: local(NINE) }]);

    expect(surface.data()).toEqual({ visits: [{ at: new Date(NINE).toISOString() }] });
  });
});
