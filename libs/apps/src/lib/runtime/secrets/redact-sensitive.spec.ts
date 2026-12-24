import { describe, expect, it } from 'vitest';
import type { AppCatalog } from '../../catalog/app-catalog.js';
import { redactSensitive } from '../../../index.js';
import { CATALOG } from '../testing/spec-catalog.js';
import { button, input, type Json, repeater } from '../testing/widgets.js';

const catalog: AppCatalog = {
  ...CATALOG,
  password: { kind: 'input', events: ['change'], props: {}, sensitive: true },
};
const HIDDEN = '[redacted]';
const password = (path: string, more: Json = {}) => input(path, { type: 'password', ...more });
const redact = (body: Json[], data: Json) => redactSensitive(body, data, { catalog });

describe('redactSensitive', () => {
  it('replaces the value of an input whose type is sensitive in the catalog', () => {
    const data = { user: 'ada', login: { password: 'pw-1' } };

    expect(redact([input('user'), password('login.password')], data)).toEqual({
      user: 'ada',
      login: { password: HIDDEN },
    });
    expect(data).toEqual({ user: 'ada', login: { password: 'pw-1' } });
  });

  it.each([
    'current-password',
    'new-password',
    'one-time-code',
    'cc-number',
    'cc-csc',
    'billing cc-number',
    'CC-Number',
    '{{ $form.kind }}',
    { key: 'autocomplete' },
  ])('replaces the value of an input with the autocomplete %j', (autocomplete) => {
    const body = [input('secret', { props: { autocomplete } }), input('name')];

    expect(redact(body, { secret: '4111', name: 'Ada' })).toEqual({ secret: HIDDEN, name: 'Ada' });
  });

  it.each(['email', 'cc-name', 'off'])('keeps the value for the autocomplete "%s"', (word) => {
    const body = [input('value', { props: { autocomplete: word } })];

    expect(redact(body, { value: 'Ada' })).toEqual({ value: 'Ada' });
  });

  it('reads the autocomplete of each state', () => {
    const body = [input('code', { props: { autocomplete: 'off', 'autocomplete.pay': 'cc-csc' } })];

    expect(redact(body, { code: '123' })).toEqual({ code: HIDDEN });
  });

  it.each([0, false, '0', ' ', 12, true, [], ['a'], {}, { a: 1 }])(
    'replaces the secret value %j completely',
    (value) => {
      expect(redact([password('secret')], { secret: value })).toEqual({ secret: HIDDEN });
    },
  );

  it.each([undefined, null, ''])('keeps the empty secret value %j', (value) => {
    expect(redact([password('secret')], { secret: value })).toEqual({ secret: value });
    expect(redact([password('secret')], {})).toEqual({});
  });

  it('reads each row of a repeater, and rows in rows', () => {
    const body = [
      repeater('teams', [
        input('teams.items.name'),
        repeater('teams.items.people', [
          input('teams.items.people.items.name'),
          password('teams.items.people.items.pin'),
        ]),
      ]),
    ];
    const person = (name: string, pin: unknown) => ({ name, pin });
    const data = {
      teams: [
        { name: 'A', people: [person('Ada', 1), person('Bob', '')] },
        { name: 'B', people: [person('Eve', 0)] },
        { name: 'C' },
      ],
    };

    expect(redact(body, data)).toEqual({
      teams: [
        { name: 'A', people: [person('Ada', HIDDEN), person('Bob', '')] },
        { name: 'B', people: [person('Eve', HIDDEN)] },
        { name: 'C' },
      ],
    });
  });

  it('reads a repeater whose row is one secret value', () => {
    const body = [repeater('codes', [password('codes.items')])];

    expect(redact(body, { codes: ['a', '', 'b'] })).toEqual({ codes: [HIDDEN, '', HIDDEN] });
  });

  it('counts an input at a fixed index for each item, because a row can move', () => {
    const body = [
      password('cards.0.number'),
      repeater('cards', [input('cards.items.name'), input('cards.items.number')]),
    ];
    const data = {
      cards: [
        { name: 'one', number: '1' },
        { name: 'two', number: '2' },
      ],
    };

    expect(redact(body, data)).toEqual({
      cards: [
        { name: 'one', number: HIDDEN },
        { name: 'two', number: HIDDEN },
      ],
    });
    const withPin = repeater('cards', [input('cards.items.name'), password('cards.items.pin')]);
    expect(
      redact([password('cards.0.number'), withPin], { cards: [{ name: 'a', number: 1, pin: 2 }] }),
    ).toEqual({ cards: [{ name: 'a', number: HIDDEN, pin: HIDDEN }] });
    expect(redact([password('codes.1')], { codes: ['a', 'b'] })).toEqual({
      codes: [HIDDEN, HIDDEN],
    });
    expect(redact([password('codes.1')], { codes: { 1: 'b', name: 'c' } })).toEqual({
      codes: { 1: HIDDEN, name: 'c' },
    });
  });

  it.each<[string, string[], Json, Json]>([
    [
      'inside one object',
      ['cards.0.card.number', 'cards.items.card.code'],
      { cards: [{ card: { number: '1', code: '2', name: 'a' } }] },
      { cards: [{ card: { number: HIDDEN, code: HIDDEN, name: 'a' } }] },
    ],
    [
      'inside a list of the row',
      ['teams.0.people.0.number', 'teams.items.people.0.code'],
      { teams: [{ people: [{ number: '1', code: '2', name: 'a' }] }] },
      { teams: [{ people: [{ number: HIDDEN, code: HIDDEN, name: 'a' }] }] },
    ],
    [
      'inside a list that only the fixed index has',
      ['teams.0.people.0.number', 'teams.items.code'],
      { teams: [{ code: '2', people: [{ number: '1' }] }] },
      { teams: [{ code: HIDDEN, people: [{ number: HIDDEN }] }] },
    ],
    [
      'inside a list that only the row has',
      ['teams.0.code', 'teams.items.people.0.number'],
      { teams: [{ code: '2', people: [{ number: '1' }] }] },
      { teams: [{ code: HIDDEN, people: [{ number: HIDDEN }] }] },
    ],
    [
      'when only the row at the index is a list',
      ['cards.0.0', 'cards.items.code'],
      { cards: [['1'], { code: '2', name: 'a' }] },
      { cards: [[HIDDEN], { code: HIDDEN, name: 'a' }] },
    ],
    [
      'when only the row template has a list',
      ['cards.0.code', 'cards.items.0'],
      { cards: [{ code: '2', name: 'a' }, ['1']] },
      { cards: [{ code: HIDDEN, name: 'a' }, [HIDDEN]] },
    ],
    [
      'and the complete row',
      ['cards.0', 'cards.items.code'],
      { cards: [{ code: '2', name: 'a' }, { name: 'b' }] },
      { cards: [HIDDEN, HIDDEN] },
    ],
  ])('joins the inputs at a fixed index and in the rows, %s', (_name, paths, data, expected) => {
    const inRows = paths.filter((path) => path.includes('.items'));
    const atIndex = paths.filter((path) => !path.includes('.items'));
    const [list] = paths[0].split('.');
    const body = [
      ...atIndex.map((path) => password(path)),
      repeater(
        list,
        inRows.map((path) => password(path)),
      ),
    ];

    expect(redact(body, data)).toEqual(expected);
  });

  it('hides a value at a whole number only for a secret input at a whole number', () => {
    const body = [password('codes.name'), password('pin')];

    expect(redact(body, { codes: { 1: 'b', name: 'c' }, list: { 1: 'd' } })).toEqual({
      codes: { 1: 'b', name: HIDDEN },
      list: { 1: 'd' },
    });
  });

  it('reads the row template of each state', () => {
    const { props, ...rows } = repeater('rows', [input('rows.items.name')]);
    const { template } = repeater('rows', [password('rows.items.pin')]).props;
    const body = [{ ...rows, props: { ...props, 'template.long': template } }];

    expect(redact(body, { rows: [{ name: 'Ada', pin: '1' }] })).toEqual({
      rows: [{ name: 'Ada', pin: HIDDEN }],
    });
  });

  it('takes no other prop and no other widget for a row template', () => {
    const { template } = repeater('rows', [password('rows.items.pin')]).props;
    const { props, ...rows } = repeater('rows', [input('rows.items.name')]);
    const data = { rows: [{ name: 'Ada', pin: '1' }] };

    expect(redact([{ ...rows, props: { ...props, header: template } }], data)).toEqual(data);
    expect(redact([input('rows', { props: { template } })], data)).toEqual(data);
  });

  it('reads the inputs of a layout, and two inputs with one path', () => {
    const body = [
      { kind: 'layout', type: 'stack', children: [password('pin'), button('send')] },
      input('pin'),
      input('code'),
      password('code'),
    ];

    expect(redact(body, { pin: '1', code: '2' })).toEqual({ pin: HIDDEN, code: HIDDEN });
  });

  it('replaces the value of an input that the catalog does not have', () => {
    const body = [input('a', { type: 'nothing' }), input('b', { type: 'constructor' })];

    expect(redact(body, { a: '1', b: '2', c: '3' })).toEqual({ a: HIDDEN, b: HIDDEN, c: '3' });
  });

  it('reads the keys `__proto__` and `constructor` of the data as plain keys', () => {
    const body = [password('constructor.pin')];
    const data = JSON.parse('{ "__proto__": { "a": 1 }, "constructor": { "pin": "1" } }');

    const copy = redact(body, data);

    expect(Object.keys(copy)).toEqual(['__proto__', 'constructor']);
    expect(copy['constructor']).toEqual({ pin: HIDDEN });
    expect(Object.getPrototypeOf(copy)).toBe(Object.prototype);
  });

  it('copies the lists and the objects, and keeps an object of a class', () => {
    const file = new Blob(['photo']);
    const data = { list: [{ a: 1 }], file };

    const copy = redact([password('pin')], data);

    expect(copy).toEqual(data);
    expect(copy).not.toBe(data);
    expect(copy['list']).not.toBe(data.list);
    expect(copy['file']).toBe(file);
  });
});
