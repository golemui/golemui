import { describe, expect, it, vi } from 'vitest';
import { openPage } from '../testing/open-page.js';
import { button, input, type Json, repeater } from '../testing/widgets.js';

// The specs of this file have no date with a time, because its text depends on the time zone of the
// process. `time-zones.spec.ts` has them.
const FILE = new File(['text'], 'a.txt');

const INPUTS: [type: string, typed: Json, emptied: Json][] = [
  ['textinput', 'Ada', ''],
  ['numberinput', 3, undefined],
  ['checkbox', true, false],
  ['dropdown', 'red', null],
  ['tags', ['a', 'b'], []],
  ['datePicker', '2026-11-26', null],
  ['file', FILE, null],
  ['timeRange', { start: '10:00', end: '11:00' }, null],
];

/** What leaves for an input that the user emptied. An empty list and `false` are values. */
const EMPTY_VALUES: { [type: string]: Json } = { checkbox: false, tags: [] };

const PAGE = [
  ...INPUTS.map(([type]) => input(type, { type })),
  input('hidden', { exclude: { when: 'true' } }),
  input('disabled', { disabled: true }),
  input('readonly', { readonly: true }),
  repeater(
    'rows',
    INPUTS.map(([type]) => input(`rows.items.${type}`, { type })),
  ),
  button('send', { actionType: 'submit' }),
];

const NULLS = Object.fromEntries(INPUTS.map(([type]) => [type, null]));

/** Opens the page and gives the values of a submit, after a check that `getData` has the same. */
async function submitted(data: Json, act: (form: ReturnType<typeof openPage>['form']) => void) {
  const onSubmit = vi.fn();
  const { runtime, form } = openPage(PAGE, { data, onSubmit });
  runtime.start();
  act(form);
  form.submit();
  await runtime.idle();
  const [[sent]] = onSubmit.mock.calls;
  expect(runtime.getData()).toEqual(sent);
  return sent;
}

describe('the values that leave a page', () => {
  it('are `null` for each input that nobody touched, also in a row', async () => {
    const sent = await submitted({ rows: [{}] }, () => undefined);

    expect(sent).toEqual({ ...NULLS, disabled: null, readonly: null, rows: [NULLS] });
  });

  it.each(INPUTS)('are the typed value of the type %s', async (type, typed) => {
    const sent = await submitted({ rows: [{}, {}] }, (form) => {
      form.type(type, typed);
      form.type(`rows.items.${type}[1]`, typed);
    });

    expect(sent[type]).toEqual(typed);
    expect(sent.rows).toEqual([NULLS, { ...NULLS, [type]: typed }]);
  });

  it.each(INPUTS)(
    'are empty after the user removed the value of the type %s',
    async (type, typed, emptied) => {
      const sent = await submitted({ rows: [{}] }, (form) => {
        form.type(type, typed);
        form.type(`rows.items.${type}[0]`, typed);
        form.type(type, emptied);
        form.type(`rows.items.${type}[0]`, emptied);
      });

      const expected = EMPTY_VALUES[type] ?? null;
      expect(sent[type]).toEqual(expected);
      expect(sent.rows[0][type]).toEqual(expected);
    },
  );

  it('keep the same object for a file, because a copy would lose its content', async () => {
    const sent = await submitted({}, (form) => form.type('file', FILE));

    expect(sent.file).toBe(FILE);
  });

  it('have no hidden input, and have a disabled and a read-only one', async () => {
    const sent = await submitted({ hidden: 'a', disabled: 'b', readonly: 'c' }, () => undefined);

    expect(sent).not.toHaveProperty('hidden');
    expect(sent).toMatchObject({ disabled: 'b', readonly: 'c' });
  });

  it('have each key that no input edits, also a `null` and a key of a row', async () => {
    const data = { id: 7, version: null, rows: [{ id: 'a', textinput: 'x' }] };

    const sent = await submitted(data, () => undefined);

    expect(sent).toMatchObject({ id: 7, version: null, rows: [{ id: 'a', textinput: 'x' }] });
  });

  it('are a copy, so a change of the host changes nothing in the page', () => {
    const { runtime } = openPage(PAGE, { data: { tags: ['a'], other: { list: [1] } } });

    const first = runtime.getData() as Json;
    first.tags.push('b');
    first.other.list.push(2);

    expect(runtime.getData()).toMatchObject({ tags: ['a'], other: { list: [1] } });
  });

  it('have `null` for each part of a range that is empty or missing', () => {
    const { runtime, form } = openPage([
      input('stay', { type: 'rangePicker' }),
      input('slots', { type: 'rangesPicker' }),
    ]);

    form.type('stay', { start: '', end: '2026-11-26' });
    form.type('slots', [{ start: '2026-11-26' }, { start: undefined, end: '' }]);

    expect(runtime.getData()).toEqual({
      stay: { start: null, end: '2026-11-26' },
      slots: [
        { start: '2026-11-26', end: null },
        { start: null, end: null },
      ],
    });
  });

  it('have `null` in the place of a hidden row of plain values', () => {
    const { runtime } = openPage(
      [
        repeater('names', [
          input('names.items', { exclude: { when: "$form.names.items === 'secret'" } }),
        ]),
      ],
      { data: { names: ['Ada', 'secret', 'Linus'] } },
    );

    expect(runtime.getData()).toEqual({ names: ['Ada', null, 'Linus'] });
  });
});
