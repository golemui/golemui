import { afterEach, describe, expect, it, vi } from 'vitest';
import type { PageRuntimeOptions } from './app-runtime-options.js';
import { openPage } from './testing/open-page.js';
import { validator } from './testing/spec-catalog.js';
import { button, input, type Json, repeater, text } from './testing/widgets.js';

const RULE = { validator: { type: 'string', required: true, minLength: 3 } };

/** An address with rows. The option `data` has a key `id` that no input edits. */
const PAGE = [
  input('name'),
  input('address.city', RULE),
  input('address.zip'),
  input('hidden', { exclude: { when: 'true' } }),
  input('disabled', { disabled: true }),
  input('readonly', { readonly: true }),
  input('stay', { type: 'rangePicker' }),
  repeater('lines', [input('lines.items.price'), input('lines.items.note', RULE)]),
  text('both', '{{ $form.address.zip + " " + $form.address.city }}'),
  button('send', { actionType: 'submit' }),
];

const DATA = {
  id: 7,
  address: { city: 'Madrid', zip: '28001' },
  lines: [
    { key: 'a', price: '1' },
    { key: 'b', price: '2' },
  ],
};

function open(options: Partial<PageRuntimeOptions> = {}) {
  const issues: string[] = [];
  const opened = openPage(PAGE, {
    data: DATA,
    validator,
    onIssue: ({ code, message }) => issues.push(`${code}: ${message}`),
    ...options,
  });
  return { ...opened, issues };
}

describe('updateData', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('writes two values in one change and keeps each other value', () => {
    const seen: unknown[] = [];
    const { runtime, form } = open();
    form.type('name', 'Ada');
    form.view().store.state$.subscribe(() => seen.push(form.widget('both').props.value));
    seen.length = 0;

    runtime.updateData({ 'address.city': 'Girona', 'address.zip': '17001' });

    expect(new Set(seen)).toEqual(new Set(['17001 Girona']));
    expect(runtime.getData()).toMatchObject({
      id: 7,
      name: 'Ada',
      address: { city: 'Girona', zip: '17001' },
      lines: DATA.lines,
    });
  });

  it('writes one input of a row, and the complete list of a repeater', () => {
    const { runtime, form } = open();

    runtime.updateData({ 'lines.1.price': '9' });
    expect(form.widget('lines.items.price[1]')).toBeDefined();
    expect(runtime.getData()['lines']).toEqual([
      { key: 'a', price: '1', note: null },
      { key: 'b', price: '9', note: null },
    ]);

    // The value of a row comes after the list, whatever the order of the keys is.
    runtime.updateData({ 'lines.0.price': '5', lines: [{ key: 'c', price: '4' }] });
    expect(runtime.getData()['lines']).toEqual([{ key: 'c', price: '5', note: null }]);
  });

  it.each([
    ['the list first', ['order.lines', 'order.lines.0.price']],
    ['the row first', ['order.lines.0.price', 'order.lines']],
  ])('writes a list below another key before a value of its row, with %s', (_name, paths) => {
    const values: Json = { 'order.lines': [{ price: '1' }], 'order.lines.0.price': '5' };
    const { runtime } = openPage([repeater('order.lines', [input('order.lines.items.price')])]);

    runtime.updateData(Object.fromEntries(paths.map((path) => [path, values[path]])));

    expect(runtime.getData()).toEqual({ order: { lines: [{ price: '5' }] } });
  });

  it.each(['adress.city', 'address', 'stay.start', 'lines.2.price', 'lines.items.price', 'id', ''])(
    'writes nothing at the path "%s", which has no input, and writes the other value',
    (path) => {
      const { runtime, issues } = open();
      const before = runtime.getData();
      runtime.start();

      runtime.updateData({ [path]: 'x', name: 'Ada' });

      expect(runtime.getData()).toEqual({ ...before, name: 'Ada' });
      expect(issues).toEqual([
        `INPUT_NOT_FOUND: A value was not written, because no input has the path "${path}".`,
      ]);
    },
  );

  it('writes a hidden, a disabled and a read-only input', () => {
    const { runtime, form, issues } = open();
    runtime.start();

    runtime.updateData({ hidden: 'a', disabled: 'b', readonly: 'c' });

    expect(form.view().store.getState().data).toMatchObject({
      hidden: 'a',
      disabled: 'b',
      readonly: 'c',
    });
    expect(issues).toEqual([]);
  });

  it.each([
    ['undefined', undefined, 'nothing'],
    ['a function', () => 1, 'a function'],
    [
      'a date object',
      new Date(0),
      'an object of the class "Date", write an ISO text such as "2026-12-23"',
    ],
    ['an object of a class', new Map(), 'an object of the class "Map"'],
    ['a list with undefined', [undefined], 'nothing'],
  ])('throws for %s and writes nothing of the call', (_name, value, found) => {
    const { runtime } = open();
    const before = runtime.getData();

    const call = () => runtime.updateData({ name: 'Ada', 'address.city': value as Json });

    const place = `/address.city${Array.isArray(value) ? '/0' : ''}`;
    expect(call).toThrow(
      new TypeError(
        'The values of updateData must be JSON, and these values are not:\n' +
          `- ${place}: ${found}`,
      ),
    );
    expect(runtime.getData()).toEqual(before);
    expect(() => runtime.updateData([] as Json)).toThrow(
      new TypeError('updateData needs an object, and it got an array of 0 items.'),
    );
  });

  it('writes nothing at a path into the prototype of an object', () => {
    const { runtime } = open();

    runtime.updateData(JSON.parse('{ "__proto__.polluted": 1, "constructor.name": 1 }'));

    expect({}).not.toHaveProperty('polluted');
    expect(Object.name).toBe('Object');
  });

  it('empties an input with `null`', () => {
    const { runtime, form } = open();

    runtime.updateData({ 'address.city': null });

    expect(form.view().store.getState().data['address']).toEqual({ city: undefined, zip: '28001' });
    expect(runtime.getData()['address']).toEqual({ city: null, zip: '28001' });
  });

  it('gives a time back as the text that entered, and a time with no zone gets the zone', () => {
    const at = (path: string) => input(path, { type: 'dateTimePicker' });
    const { runtime, form } = openPage(
      [at('from'), at('to'), repeater('rows', [at('rows.items.at')])],
      {
        data: { from: '2026-10-25T01:30:00Z', to: '2026-10-25T01:30:00Z', rows: [{}] },
      },
    );

    runtime.updateData({
      from: '2026-11-26T10:00:00+01:00',
      to: '2026-11-26T10:00:00',
      'rows.0.at': '2026-10-25T01:30:00Z',
    });

    // The input shows a local text, in the zone of this process.
    expect(form.view().store.getState().data['from']).toMatch(/^2026-11-2[5-7]T\d\d:\d\d:00$/);
    expect(runtime.getData()).toEqual({
      from: '2026-11-26T10:00:00+01:00',
      to: new Date('2026-11-26T10:00:00').toISOString(),
      rows: [{ at: '2026-10-25T01:30:00Z' }],
    });
  });

  it('works with a copy of the values', () => {
    const { runtime } = open();
    const lines = [{ price: '3' }];

    runtime.updateData({ lines });
    lines[0].price = 'changed';

    expect(runtime.getData()['lines']).toEqual([{ price: '3', note: null }]);
  });

  it('shows the message of a wrong value with `validateOn: "change"` and only at the named input', () => {
    const { runtime, form } = open({ validateOn: 'change' });

    runtime.updateData({ 'address.city': 'X' });

    expect(form.messages('address.city')).toEqual(['Too short']);
    expect(form.messages('lines.items.note[0]')).toEqual([]);
    runtime.updateData({ 'address.city': 'Girona' });
    expect(form.messages('address.city')).toEqual([]);
  });

  it('shows no message with `validateOn: "submit"` before a submit', () => {
    const { runtime, form } = open({ validateOn: 'submit' });

    runtime.updateData({ 'address.city': 'X' });

    expect(form.messages('address.city')).toEqual([]);
  });

  it('removes the message of the server and the one of the widget at the named input', async () => {
    const fields = { 'address.city': 'Unknown', name: 'Taken', 'lines.0.note': 'Too long' };
    const { runtime, form } = open({
      onSubmit: () => Promise.reject({ fields }),
      data: { ...DATA, lines: [{ note: 'abcd' }] },
    });
    runtime.start();
    form.submit();
    await runtime.idle();
    form.view().store.dispatch({
      type: 'INJECT_VALIDATION_ISSUES',
      payload: { path: 'address.zip', issues: ['Not a number'], reportedByWidget: true },
    });
    expect(form.messages('address.zip')).toEqual(['Not a number']);
    expect(form.messages('lines.items.note[0]')).toEqual(['Too long']);

    runtime.updateData({
      'address.city': 'Girona',
      'address.zip': '17001',
      lines: [{ note: 'xyz' }],
    });

    expect(form.messages('address.city')).toEqual([]);
    expect(form.messages('address.zip')).toEqual([]);
    expect(form.messages('lines.items.note[0]')).toEqual([]);
    expect(form.messages('name')).toEqual(['Taken']);
  });

  it('gives no `onEvent`, so a call inside `onEvent` ends', () => {
    const onEvent = vi.fn(() => runtime.updateData({ 'address.city': 'Girona' }));
    const body = [
      input('zip', { on: { change: 'zipChanged' } }),
      input('address.city', { on: { change: 'cityChanged' } }),
    ];
    const { runtime, form } = openPage(body, { onEvent });
    runtime.start();

    form.type('zip', '17001');

    expect(onEvent).toHaveBeenCalledTimes(1);
    expect(runtime.getData()).toEqual({ zip: '17001', address: { city: 'Girona' } });
  });

  it('works before `start()` and between `stop()` and `start()`', () => {
    const { runtime, issues } = open();

    runtime.updateData({ name: 'Ada', wrong: 1 });
    expect(runtime.getData()['name']).toBe('Ada');
    expect(issues).toEqual([]);
    runtime.start();
    expect(issues).toHaveLength(1);
    runtime.stop();
    runtime.updateData({ name: 'Linus' });

    expect(runtime.getData()['name']).toBe('Linus');
  });

  it('keeps the values while the error view is shown, and the page shows them after it', () => {
    const { runtime, form } = open();
    runtime.setError({ message: 'Wait' });

    runtime.updateData({ 'address.city': 'Girona' });
    expect(runtime.getData()).toMatchObject({ address: { city: 'Girona' } });
    runtime.setError(null);

    expect(form.widget('both').props.value).toBe('28001 Girona');
  });

  it('writes nothing of a call whose list makes too many widgets', () => {
    const { runtime, issues, form } = open();
    const before = runtime.getData();
    runtime.start();

    runtime.updateData({ name: 'Ada', lines: Array.from({ length: 10_000 }, () => ({})) });

    expect(runtime.getData()).toEqual(before);
    expect(issues).toEqual([expect.stringMatching(/^VALUE_TOO_LARGE: .* more than 10000 widgets/)]);
    expect(form.view().health).toEqual({ status: 'ok' });
  });
});
