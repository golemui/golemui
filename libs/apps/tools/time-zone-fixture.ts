/**
 * Opens a page with each kind of input for a date with a time, writes values into it as a user
 * does, and prints the data of the page as JSON. `runtime/surface/time-zones.spec.ts` runs it one
 * time for each time zone, because a process has one zone.
 */
import { openPage } from '../src/lib/runtime/testing/open-page.js';
import { input, repeater, text } from '../src/lib/runtime/testing/widgets.js';

const picker = (path: string) => input(path, { type: 'dateTimePicker' });

const { runtime, form } = openPage(
  [
    picker('typed'),
    picker('typedWithNoSeconds'),
    picker('missingHourOfMadrid'),
    picker('missingHourOfNewYork'),
    picker('doubleHourOfMadrid'),
    picker('doubleHourOfNewYork'),
    picker('enteredWithNoZone'),
    picker('secondDoubleHour'),
    picker('writtenAgain'),
    picker('changed'),
    picker('westOfUtc'),
    picker('nightInMarch'),
    picker('nightWithNoMidnight'),
    picker('lastSecond'),
    picker('dateOnly'),
    input('day', { type: 'datePicker' }),
    input('note'),
    input('stay', { type: 'rangePicker' }),
    input('openStay', { type: 'rangePicker' }),
    input('slots', { type: 'rangesPicker' }),
    repeater('visits', [picker('visits.items.at')]),
    text('shown', '{{ $form.secondDoubleHour }}'),
  ],
  {
    data: {
      enteredWithNoZone: '2026-11-26T10:00:00',
      secondDoubleHour: '2026-10-25T01:30:00Z',
      writtenAgain: '2026-10-25T03:30:00+02:00',
      changed: '2026-10-25T01:30:00Z',
      westOfUtc: '2026-01-05T09:00:00-05:00',
      lastSecond: '9999-12-31T23:59:59Z',
      dateOnly: '2026-11-26',
      day: '2026-11-26',
      note: '2026-10-25T01:30:00Z',
      stay: { start: '2026-11-26T09:00:00Z', end: '2026-11-27T09:00:00Z' },
      openStay: { start: '2026-11-26T09:00:00Z', end: null },
      slots: [
        { start: '2026-10-25T01:30:00Z', end: '2026-10-25T05:00:00Z' },
        { start: '2026-11-26T09:00:00Z', end: '2026-11-26T10:00:00Z' },
      ],
      visits: [{ at: '2026-10-25T01:30:00Z' }, { at: '2026-11-26T09:00:00Z' }],
    },
  },
);

const localTexts = structuredClone(form.view().store.getState().data);

form.type('typed', '2026-11-26T10:00:00');
form.type('typedWithNoSeconds', '2026-11-26T10:00');
form.type('missingHourOfMadrid', '2027-03-28T02:30:00');
form.type('missingHourOfNewYork', '2027-03-14T02:30:00');
form.type('doubleHourOfMadrid', '2026-10-25T02:30:00');
form.type('doubleHourOfNewYork', '2026-11-01T01:30:00');
form.type('writtenAgain', '2020-01-01T00:00:00');
form.type('writtenAgain', localTexts['writtenAgain']);
form.type('changed', '2026-07-01T12:00:00');
// The clock of Madrid had no 02:30 on this day of the year 2000.
form.type('nightInMarch', '2026-03-26T02:30:00');
// The clock of Nuuk goes from 23:00 of this day to 00:00 of the next one.
form.type('nightWithNoMidnight', '2026-03-28T23:30:00');
form.type('stay', { ...localTexts['stay'], end: '2026-11-28T10:00:00' });
// The widget writes the complete list at each change, here in another order and with a new range.
form.type('slots', [
  { start: '2026-07-01T08:00:00', end: '2026-07-01T09:00:00' },
  localTexts['slots'][1],
  localTexts['slots'][0],
]);

console.log(
  JSON.stringify({
    minutesToUtc: new Date('2026-01-01T00:00:00Z').getTimezoneOffset(),
    shown: form.widget('shown').props.value,
    localTexts,
    data: runtime.getData(),
  }),
);
