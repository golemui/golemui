import { get } from '@golemui/core/internals';
import { describe, expect, it } from 'vitest';
import type { AppDocument } from '../../format/app-document.js';
import { nameWidgets } from '../../operations/name-widgets.js';
import { type CompiledSurface, compileSurface } from '../compile/compile-surface.js';
import { openSurface } from '../testing/open-surface.js';
import { CATALOG } from '../testing/spec-catalog.js';
import type { ShownForm } from '../testing/show-form.js';
import { input, type Json, repeater } from '../testing/widgets.js';
import type { OpenForm } from './surface.js';

// The record is the data that the page got or that a save sent. A save can have only some values,
// and it can end after a new definition.

function compiled(...body: Json[]): CompiledSurface {
  const document = nameWidgets({ pages: { page: { body } } } as unknown as AppDocument);
  return compileSurface({ states: {}, body: document.pages['page'].body }, CATALOG, true);
}

const note = input('note');
const lines = (...columns: Json[]) =>
  repeater('lines', [input('lines.items.name', { uid: 'name' }), ...columns], { uid: 'lines' });
const price = input('lines.items.price', { uid: 'price' });
const tags = (defaultValue?: string) =>
  repeater('tags', [input('tags.items', { uid: 'tag', defaultValue })], { uid: 'tags' });
const RECORD_LINES = [{ id: 1, name: 'a', price: 1 }];

/** What a request gives back that sent all values of `data`. */
const allOf = (surface: OpenForm, data: Json) =>
  surface.sentData(data, { values: [''], lists: [] }, {});

/** What a request gives back that sent only some values of `data`. */
const sentOf = (surface: OpenForm, data: Json, ...values: string[]) =>
  surface.sentData(data, { values, lists: [] }, {});

describe('the values that a step wrote and that no input edits', () => {
  const RECORD = { note: 'n', lines: [{ id: 1, name: 'pen', price: 10 }] };
  const WRITTEN = [
    { id: 1, name: 'pen', price: 99 },
    { name: 'ink', price: 5 },
  ];
  const changes: [string, (surface: OpenForm) => void][] = [
    [
      'a save of another value',
      (surface) => surface.markSaved(sentOf(surface, surface.data(), 'note')),
    ],
    [
      'a new definition',
      (surface) =>
        surface.replaceDefinition(compiled(input('note', { label: 'Note' }), lines()), {}),
    ],
  ];

  it.each(changes)('stay after %s', (_what, change) => {
    const { surface, form } = openSurface([note, lines()]);
    surface.fill(RECORD);
    form.type('lines', WRITTEN);
    form.type('note', 'typed');

    change(surface);

    expect(surface.data()).toEqual({ note: 'typed', lines: WRITTEN });
    expect(surface.typedPaths()).toContain('lines');
  });

  it.each(changes)('stay after %s, also with one `id` in two rows', (_what, change) => {
    const rows = [WRITTEN[0], { id: 1, name: 'copy', price: 3 }];
    const { surface, form } = openSurface([note, lines()]);
    surface.fill(RECORD);
    form.type('lines', rows);

    change(surface);

    expect(surface.data()).toEqual({ note: 'n', lines: rows });
  });

  it.each(changes)('are still no list after %s', (_what, change) => {
    const { surface, form } = openSurface([note, lines()]);
    surface.fill(RECORD);
    form.type('lines', null);

    change(surface);

    expect(surface.data()).toEqual({ note: 'n', lines: null });
    expect(surface.typedPaths()).toContain('lines');
  });
});

describe('a save of one value', () => {
  it('keeps the other items of a list with an input for each item', () => {
    const { surface, form } = openSurface([input('phones.0'), input('phones.1')]);
    surface.fill({ phones: ['1', '2', '3'] });
    form.type('phones.0', '9');

    surface.markSaved(sentOf(surface, surface.data(), 'phones.0'));
    surface.replaceDefinition(compiled(input('phones.0'), input('phones.1'), note), {});

    expect(surface.data()).toEqual({ phones: ['9', '2', '3'], note: null });
    expect(surface.hasUnsavedChanges()).toBe(false);

    form.type('phones.1', 'typed');
    surface.replaceDefinition(compiled(input('phones.0')), {});

    expect(surface.data()).toEqual({ phones: ['9', '2', '3'] });
  });

  it('gives the record no `defaultValue` that was not sent', () => {
    const kind = input('lines.items.kind', { uid: 'kind', defaultValue: 'x' });
    const { surface, form } = openSurface([lines(kind)]);
    surface.fill({ lines: [{ id: 1, name: 'a' }] });
    form.type('name[0]', 'typed');

    surface.markSaved(sentOf(surface, surface.data(), 'lines.0.name'));
    surface.replaceDefinition(compiled(lines()), {});

    expect(surface.data()).toEqual({ lines: [{ id: 1, name: 'typed' }] });
  });

  it('gives the record each row of a `defaultValue`, also in a row', () => {
    const devs = repeater('teams.items.devs', [input('teams.items.devs.items.name')], {
      uid: 'devs',
      defaultValue: [{ name: 'a' }, { name: 'b' }],
    });
    const { surface, form } = openSurface([repeater('teams', [devs])]);
    surface.fill({ teams: [{ id: 1 }] });
    form.type('teams.items.devs.items.name[0][1]', 'typed');

    surface.markSaved(sentOf(surface, surface.data(), 'teams.0.devs.1.name'));
    surface.replaceDefinition(compiled(repeater('teams', [devs]), note), {});

    expect(surface.data()).toEqual({
      teams: [{ id: 1, devs: [{ name: 'a' }, { name: 'typed' }] }],
      note: null,
    });
  });

  it('gives the record each list of a `defaultValue` around the value', () => {
    const devs = repeater('teams.items.devs', [input('teams.items.devs.items.name')], {
      uid: 'devs',
    });
    const teams = repeater('teams', [input('teams.items.name'), devs], {
      uid: 'teams',
      defaultValue: [{ name: 't', devs: [{ name: 'a' }] }],
    });
    const { surface, form } = openSurface([teams]);
    surface.fill({});
    form.type('teams.items.devs.items.name[0][0]', 'typed');

    surface.markSaved(sentOf(surface, surface.data(), 'teams.0.devs.0.name'));
    surface.replaceDefinition(compiled(note), {});

    expect(surface.data()).toEqual({
      teams: [{ name: 't', devs: [{ name: 'typed' }] }],
      note: null,
    });
  });

  it('gives the record only the sent part of an object', () => {
    const { surface, form } = openSurface([input('address.city')]);
    surface.fill({ address: { city: 'Paris', zip: '1' } });
    form.type('address.city', 'Rome');
    const data = surface.data();

    surface.markSaved(sentOf(surface, data, 'address.city'));
    surface.replaceDefinition(compiled(input('address.zip')), {});
    form.type('address.zip', 'typed');
    surface.replaceDefinition(compiled(note), {});

    expect(surface.data()).toEqual({ address: { city: 'Rome', zip: '1' }, note: null });
  });

  it('changes nothing in a later visit whose page has no such list', () => {
    const first = openSurface([lines()]);
    first.surface.fill({ lines: RECORD_LINES });
    first.form.type('name[0]', 'typed');
    const sent = sentOf(first.surface, first.surface.data(), 'lines.0.name');
    const { surface } = openSurface([note]);
    surface.fill({ lines: RECORD_LINES, note: 'n' });

    surface.markSaved(sent);

    expect(surface.data()).toEqual({ lines: RECORD_LINES, note: 'n' });
    expect(surface.hasUnsavedChanges()).toBe(false);
  });

  it('is known in a later visit of the page, which got the text of the earlier one', () => {
    const rows = [
      { id: 1, name: 'a' },
      { id: 2, name: 'b' },
    ];
    const first = openSurface([lines()]);
    first.surface.fill({ lines: rows });
    first.form.type('name[0]', 'typed');
    const sent = sentOf(first.surface, first.surface.data(), 'lines.0.name');
    const { surface } = openSurface([lines()], { typedText: first.surface.typedText() });
    surface.fill({ lines: rows });

    surface.markSaved(sent);
    surface.fill({
      lines: [
        { id: 1, name: 'typed' },
        { id: 2, name: 'new' },
      ],
    });

    expect(surface.data()).toEqual({
      lines: [
        { id: 1, name: 'typed' },
        { id: 2, name: 'new' },
      ],
    });
    expect(surface.hasUnsavedChanges()).toBe(false);
  });
});

// The source of the page loads again after each save, so a save says nothing about a removed input.
describe('a save that ends after a new definition', () => {
  it.each<[string, Json[], string, string, Json[][]]>([
    ['goes and comes back', [input('title')], 'title', 'title', [[], [input('title')]]],
    ['goes', [input('title')], 'title', 'title', [[]]],
    ['goes with its group', [input('address.city')], 'address.city', 'address.city', [[]]],
    ['goes from its row', [lines(price)], 'price[0]', 'lines.0.price', [[lines()]]],
    [
      'gets a smaller part',
      [input('address')],
      'address',
      'address',
      [[input('address.city')], [input('address.city'), note]],
    ],
  ])(
    'leaves the value of an input that %s to the reload',
    (_what, body, uid, path, definitions) => {
      const { surface, form } = openSurface(body);
      const record = {
        title: 'old',
        address: { city: 'Paris', zip: '1' },
        lines: [{ id: 1, name: 'a', price: 1 }],
      };
      surface.fill(record);
      const typed = path === 'address' ? { city: 'Rome', zip: '1' } : 'typed';
      form.type(uid, typed);
      const data = surface.data();

      for (const definition of definitions) {
        surface.replaceDefinition(compiled(...definition), {});
      }
      const { data: before } = surface.store.getState();
      surface.markSaved(sentOf(surface, data, path));
      expect(surface.store.getState().data === before).toBe(true);
      expect(get(surface.data(), path)).toEqual(get(record, path));
      expect(surface.hasUnsavedChanges()).toBe(false);

      surface.fill(data);
      expect(surface.data()).toMatchObject(data);
      expect(surface.hasUnsavedChanges()).toBe(false);
    },
  );

  it('does not write into a row that nothing names any more', () => {
    const { surface, form } = openSurface([lines(price)]);
    const rows = [
      { id: 1, name: 'a', price: 1 },
      { id: 2, name: 'b', price: 2 },
    ];
    surface.fill({ lines: rows });
    form.removeRow('lines', 0);
    form.type('price[0]', 9);
    const data = surface.data();

    surface.replaceDefinition(compiled(note), {});
    surface.markSaved(sentOf(surface, data, 'lines.0.price'));

    expect(surface.data()).toEqual({ lines: rows, note: null });
  });

  it('keeps the values that a step wrote and that no input edits', () => {
    const { surface, form } = openSurface([note, lines()]);
    surface.fill({ note: 'n', lines: [{ id: 1, name: 'pen', price: 10 }] });
    form.type('lines', [
      { id: 1, name: 'pen', price: 99 },
      { name: 'ink', price: 5 },
    ]);
    form.type('note', 'typed');
    const data = surface.data();

    surface.replaceDefinition(compiled(input('note', { label: 'Note' }), lines()), {});
    surface.markSaved(sentOf(surface, data, 'note'));

    expect(surface.data()).toEqual(data);
    expect(surface.typedPaths()).toEqual(['lines']);
  });

  const PASSWORD = { autocomplete: 'current-password' };
  const pin = (props: Json) => input('lines.items.pin', { uid: 'pin', props });

  it.each<[string, Json[], string, string, Json[][]]>([
    ['whose input is gone', [input('pass', { props: PASSWORD })], 'pass', 'pass', [[note]]],
    [
      'in a group',
      [input('login.pass', { props: PASSWORD })],
      'login.pass',
      'login.pass',
      [[note]],
    ],
    ['in a row', [lines(pin(PASSWORD))], 'pin[0]', 'lines.0.pin', [[lines()]]],
    ['in a row of a removed list', [lines(pin(PASSWORD))], 'pin[0]', 'lines.0.pin', [[note]]],
  ])('does not give back a secret value %s', (_what, body, uid, path, definitions) => {
    const { surface, form } = openSurface(body);
    surface.fill({ lines: [{ id: 1, name: 'a' }] });
    form.type(uid, 'typed-secret');
    const data = surface.data();

    for (const definition of definitions) {
      surface.replaceDefinition(compiled(...definition), {});
    }
    surface.markSaved(sentOf(surface, data, path));
    surface.replaceDefinition(compiled(...definitions[0], input('other')), {});

    expect(JSON.stringify(data)).toContain('typed-secret');
    expect(JSON.stringify([surface.data(), surface.typedText()])).not.toContain('typed-secret');
  });

  it('gives a secret value to no input that came later at the same place', () => {
    const { surface, form } = openSurface([
      input('pass', { props: PASSWORD }),
      lines(pin(PASSWORD)),
    ]);
    surface.fill({ lines: [{ id: 1, name: 'a' }] });
    form.type('pass', 'typed-secret');
    form.type('pin[0]', 'typed-secret');
    const data = surface.data();

    surface.replaceDefinition(compiled(note), {});
    surface.replaceDefinition(compiled(input('pass'), lines(pin({}))), {});
    surface.markSaved(sentOf(surface, data, 'pass', 'lines.0.pin'));

    expect(surface.data()).toEqual({ pass: null, lines: [{ id: 1, name: 'a', pin: null }] });
    expect(surface.hasUnsavedChanges()).toBe(false);
  });

  it.each<[string, Json, Json, Json]>([
    ['a value', 'title', 'sent', 'old'],
    ['a value in a row', 'price[0]', 9, 1],
    ['an added row', 'lines', [{ id: 1, name: 'a', price: 1 }, { name: 'b' }], RECORD_LINES],
  ])('keeps %s that the user changed back after the click', (_what, uid, sent, before) => {
    const body = [input('title'), lines(price)];
    const { surface, form } = openSurface([...body, note]);
    const record = { title: 'old', lines: RECORD_LINES, note: 'n' };
    surface.fill(record);
    form.type(uid, sent);
    const data = surface.data();

    surface.replaceDefinition(compiled(...body, input('note', { label: 'Note' })), {});
    form.type(uid, before);
    surface.markSaved(allOf(surface, data));

    expect(surface.data()).toEqual(record);
    expect(surface.hasUnsavedChanges()).toBe(true);
  });

  it.each<[string, Json[][]]>([
    ['whose list is gone', [[note]]],
    ['whose list was gone for a time', [[note], [lines(price), note]]],
    ['whose list has no column `price` any more', [[lines(), note]]],
    [
      'whose list lost each column for a time',
      [
        [repeater('lines', []), note],
        [lines(), note],
      ],
    ],
  ])('leaves the sent rows %s to the reload', (_what, definitions) => {
    const { surface, form } = openSurface([lines(price), note]);
    surface.fill({ lines: [...RECORD_LINES, { id: 2, name: 'b', price: 2 }], note: 'n' });
    form.type('price[0]', 9);
    form.removeRow('lines', 1);
    form.addRow('lines');
    form.type('name[1]', 'ink');
    form.type('price[1]', 5);
    const data = surface.data();

    for (const definition of definitions) {
      surface.replaceDefinition(compiled(...definition), {});
    }
    surface.markSaved(allOf(surface, data));
    expect(surface.hasUnsavedChanges()).toBe(false);

    const saved = {
      lines: [
        { id: 1, name: 'a', price: 9 },
        { id: 3, name: 'ink', price: 5 },
      ],
      note: 'n',
    };
    surface.fill(saved);
    expect(surface.data()).toEqual(saved);
    expect(surface.hasUnsavedChanges()).toBe(false);
  });

  it('keeps an added row of which the new definition shows no value', () => {
    const { surface, form } = openSurface([lines()]);
    surface.fill({ lines: RECORD_LINES });
    form.addRow('lines');
    form.type('name[1]', 'ink');
    const data = surface.data();

    surface.replaceDefinition(compiled(repeater('lines', [price], { uid: 'lines' })), {});
    surface.markSaved(allOf(surface, data));
    surface.fill({ lines: [...RECORD_LINES, { id: 2, name: 'ink', price: 5 }] });

    expect(surface.data()).toEqual({ lines: [...RECORD_LINES, { id: 2, name: 'ink', price: 5 }] });
  });

  it('keeps the part of a sent object that the user typed later', () => {
    const { surface, form } = openSurface([input('address')]);
    surface.fill({ address: { city: 'Paris', zip: '1' } });
    form.type('address', { city: 'sent', zip: 'sent' });
    const data = surface.data();

    surface.replaceDefinition(compiled(input('address.city'), input('address.zip')), {});
    form.type('address.zip', 'later');
    surface.markSaved(sentOf(surface, data, 'address'));
    surface.fill(data);

    expect(surface.data()).toEqual({ address: { city: 'sent', zip: 'later' } });
    expect(surface.typedPaths()).toEqual(['address.zip']);
  });

  /** The uid of an input, for example `price[0]` for `lines.0.price`. */
  const uidOf = (path: string) => path.replace(/^lines\.(\d+)\.(\w+)$/, '$2[$1]');

  it.each<[string, Json, Json[], string, Json[][], string]>([
    ['one value', {}, [input('title')], 'title', [[note], [input('title')]], 'title'],
    [
      'a cell',
      { lines: [{ id: 1, name: 'a' }] },
      [lines(price)],
      'lines.0.price',
      [[lines()], [lines(price)]],
      'lines.0.price',
    ],
    [
      'another cell of the list',
      { lines: RECORD_LINES },
      [lines(price)],
      'lines.0.price',
      [[note], [lines(price)]],
      'lines.0.name',
    ],
  ])(
    'keeps the later text in %s of an input that came back',
    (_what, record, body, path, definitions, laterPath) => {
      const { surface, form } = openSurface(body);
      surface.fill(record);
      form.type(uidOf(path), 'sent');
      const data = surface.data();

      for (const definition of definitions) {
        surface.replaceDefinition(compiled(...definition), {});
      }
      form.type(uidOf(laterPath), 'later');
      surface.markSaved(allOf(surface, data));
      expect(get(surface.data(), laterPath)).toBe('later');
      surface.fill(data);

      expect(get(surface.data(), laterPath)).toBe('later');
      const isSamePlace = path === laterPath;
      expect(get(surface.data(), path)).toBe(isSamePlace ? 'later' : 'sent');
      expect(surface.typedPaths()).toHaveLength(1);
    },
  );

  it.each<[string, Json, string[]]>([
    ['the complete data of a new record', {}, ['']],
    ['the part of a new record', {}, ['address.city']],
    ['the complete data', { address: { city: 'Paris', zip: '1' } }, ['']],
    ['the part', { address: { city: 'Paris', zip: '1' } }, ['address.city']],
  ])(
    'leaves a new input for the complete object to the reload after %s',
    (_what, record, paths) => {
      const { surface, form } = openSurface([input('address.city')]);
      surface.fill(record);
      form.type('address.city', 'Rome');
      const data = surface.data();

      surface.replaceDefinition(compiled(input('address')), {});
      surface.markSaved(sentOf(surface, data, ...paths));
      expect(surface.hasUnsavedChanges()).toBe(false);
      surface.replaceDefinition(compiled(note), {});
      expect(surface.data()).toEqual({ ...record, note: null });
      surface.replaceDefinition(compiled(input('address')), {});
      surface.fill({ address: { city: 'Rome', zip: '2' } });

      expect(surface.data()).toEqual({ address: { city: 'Rome', zip: '2' } });
    },
  );

  it.each<[string, Json[], Json, Json[]]>([
    [
      'text in an input with another `defaultValue`',
      [input('kind', { defaultValue: 'x' })],
      'sent',
      [input('kind', { defaultValue: 'y' })],
    ],
    ['empty value of an input that stays', [input('kind')], null, [input('kind'), note]],
    [
      'object with one key less',
      [input('kind')],
      { city: 'Rome' },
      [input('kind'), input('kind.city')],
    ],
  ])('has saved the %s', (_what, body, value, definition) => {
    const { surface, form } = openSurface(body);
    surface.fill({ kind: { city: 'Paris', zip: '1' } });
    form.type('kind', value);
    const data = surface.data();

    surface.replaceDefinition(compiled(...definition), {});
    expect(surface.hasUnsavedChanges()).toBe(true);
    surface.markSaved(allOf(surface, data));

    expect(surface.data()).toMatchObject({ kind: value });
    expect(surface.hasUnsavedChanges()).toBe(false);
    // The record has it too.
    surface.replaceDefinition(compiled(input('other')), {});
    expect(surface.data()['kind']).toEqual(value);
  });

  it.each<[string, Json[], Json[][], string, string]>([
    [
      'a column that came after the click',
      [note],
      [[lines(price)], [lines()], [lines(price)]],
      'price[0]',
      'lines.0.price',
    ],
    [
      'the first column of a list',
      [repeater('lines', [])],
      [[lines(price)], [repeater('lines', [])], [lines(price)]],
      'price[0]',
      'lines.0.price',
    ],
    [
      'a part of an object that came after the click',
      [note],
      [[input('address.city'), input('address.zip')], [input('address.zip')]],
      'address.zip',
      'address.zip',
    ],
    [
      'the complete object in place of a part that came after the click',
      [note],
      [[input('address.city')], [input('address')]],
      'address',
      'address',
    ],
  ])('keeps the empty value of %s', (_what, body, definitions, uid, path) => {
    const { surface, form } = openSurface(body);
    const record = { note: 'n', lines: RECORD_LINES, address: { city: 'Paris', zip: '1' } };
    surface.fill(record);
    const data = surface.data();

    for (const definition of definitions) {
      surface.replaceDefinition(compiled(...definition), {});
    }
    form.type(uid, null);
    surface.markSaved(allOf(surface, data));
    surface.fill(record);

    expect(get(surface.data(), path)).toBeNull();
    expect(surface.typedPaths()).toEqual([path]);
  });

  it('writes no cell of an inner list into another row when the list is gone', () => {
    const parts = repeater(
      'lines.items.parts',
      [input('lines.items.parts.items.t', { uid: 't' })],
      {
        uid: 'parts',
      },
    );
    const record = {
      lines: [
        {
          id: 1,
          name: 'a',
          parts: [
            { id: 5, t: 'x' },
            { id: 6, t: 'y' },
          ],
        },
      ],
    };
    const { surface, form } = openSurface([lines(parts)]);
    surface.fill(record);
    form.removeRow('parts[0]', 0);
    form.type('t[0][0]', 'typed');
    const data = surface.data();

    surface.replaceDefinition(compiled(lines()), {});
    surface.markSaved(sentOf(surface, data, 'lines.0.parts.0.t'));
    surface.replaceDefinition(compiled(note), {});

    expect(surface.data()).toEqual({ ...record, note: null });
  });

  it.each<[string, Json, string | null]>([
    ['`defaultValue`', input('kind', { defaultValue: 'x' }), 'x'],
    ['empty value', input('kind'), null],
  ])('does not save the new `defaultValue` in place of the sent %s', (_what, kind, value) => {
    const { surface } = openSurface([kind]);
    surface.fill({});
    const data = surface.data();

    surface.replaceDefinition(compiled(input('kind', { defaultValue: 'y' })), {});
    expect(surface.data()).toEqual({ kind: 'y' });
    surface.markSaved(data);
    expect(surface.hasUnsavedChanges()).toBe(false);
    surface.fill({ kind: value });

    expect(surface.data()).toEqual({ kind: value });
    expect(surface.hasUnsavedChanges()).toBe(false);
  });

  it('does not save the old `defaultValue` over a value that came after the new definition', () => {
    const kind = (defaultValue: string) => input('kind', { defaultValue });
    const { surface } = openSurface([kind('x')]);
    surface.fill({});
    const sent = allOf(surface, surface.data());
    surface.replaceDefinition(compiled(kind('y')), {});
    // The form wrote the new `defaultValue`, because its record had no value then.
    surface.fill({ kind: 'z' });

    surface.markSaved(sent);

    expect(surface.data()).toEqual({ kind: 'z' });
    expect(surface.hasUnsavedChanges()).toBe(false);
    // Without the input, the form has the value of its record.
    surface.replaceDefinition(compiled(note), {});
    surface.replaceDefinition(compiled(kind('y')), {});
    expect(surface.data()).toMatchObject({ kind: 'z' });
  });

  it('gives the record a sent `defaultValue` that a new definition still has', () => {
    const kind = (defaultValue: string) => input('kind', { defaultValue });
    const { surface } = openSurface([kind('x')]);
    surface.fill({});
    const data = surface.data();

    surface.replaceDefinition(compiled(kind('x'), note), {});
    surface.markSaved(allOf(surface, data));
    surface.replaceDefinition(compiled(kind('y'), note), {});

    expect(surface.data()).toEqual({ kind: 'x', note: null });
  });

  it('has no removed row again after the reload when its list is gone', () => {
    const { surface, form } = openSurface([lines(), note]);
    surface.fill({ lines: [...RECORD_LINES, { id: 2, name: 'b', price: 2 }], note: 'n' });
    form.removeRow('lines', 1);
    const data = surface.data();

    surface.replaceDefinition(compiled(note), {});
    surface.markSaved(allOf(surface, data));
    surface.fill(data);

    expect(surface.data()).toEqual({ lines: RECORD_LINES, note: 'n' });
  });

  it.each<[string, Json, Json, string]>([
    ['the new `defaultValue`', { kind: 'a' }, 'y', 'y'],
    ['another text', {}, 'z', 'y'],
    ['the `defaultValue` of both definitions', {}, 'x', 'x'],
  ])('keeps %s that the user typed after the click', (_what, record, later, newDefault) => {
    const kind = (defaultValue: string) => input('kind', { defaultValue });
    const { surface, form } = openSurface([kind('x')]);
    surface.fill(record);
    form.type('kind', 'sent');
    const data = surface.data();

    surface.replaceDefinition(compiled(kind(newDefault), note), {});
    form.type('kind', later);
    surface.markSaved(sentOf(surface, data, 'kind'));

    expect(surface.data()).toEqual({ kind: later, note: null });
    expect(surface.typedPaths()).toEqual(['kind']);
  });

  const picker = (path: string) => input(path, { type: 'dateTimePicker' });
  it.each<[string, Json, string, (at: string) => Json, Json[][]]>([
    [
      'two inputs in place of a range',
      input('visit', { type: 'rangePicker' }),
      'visit',
      (at) => ({ visit: { start: at, end: '2026-01-02T09:00:00Z' } }),
      [[picker('visit.start'), picker('visit.end')]],
    ],
    ['an input that comes back', picker('at'), 'at', (at) => ({ at }), [[], [picker('at')]]],
  ])(
    'leaves the exact sent moment to the reload, with %s',
    (_what, before, path, dataAt, definitions) => {
      const sentData = dataAt('2026-01-01T09:00:00.750Z');
      const { surface } = openSurface([before]);
      surface.fill(dataAt('2026-01-01T09:00:00.250Z'));
      surface.setData(sentData);
      const data = surface.data();

      for (const definition of definitions) {
        surface.replaceDefinition(compiled(...definition), {});
      }
      surface.markSaved(sentOf(surface, data, path));
      expect(surface.hasUnsavedChanges()).toBe(false);
      surface.fill(sentData);

      expect(surface.data()).toEqual(sentData);
      expect(surface.hasUnsavedChanges()).toBe(false);
    },
  );

  it('leaves a removed input to the reload after many definitions of a later visit', () => {
    const first = openSurface([input('title')]);
    first.surface.fill({ title: 'old' });
    first.form.type('title', 'sent');
    const sent = sentOf(first.surface, first.surface.data(), 'title');
    const { surface } = openSurface([input('title')]);
    surface.fill({ title: 'old' });

    for (let count = 0; count < 150; count += 1) {
      surface.replaceDefinition(compiled(input('note', { label: `Note ${count}` })), {});
    }
    surface.replaceDefinition(compiled(input('title')), {});
    surface.markSaved(sent);
    expect(surface.hasUnsavedChanges()).toBe(false);
    surface.fill({ title: 'sent' });

    expect(surface.data()).toMatchObject({ title: 'sent' });
  });

  it('leaves an input that comes back to the reload when the page had too many rows', () => {
    const columns = ['a', 'b', 'c'].map((key) => input(`lines.items.${key}`));
    const { surface, form } = openSurface([input('title')]);
    const rows = Array.from({ length: 6000 }, (_, index) => ({ id: index + 1, name: 'pen' }));
    surface.fill({ title: 'old', lines: rows });
    form.type('title', 'sent');
    const data = surface.data();

    surface.replaceDefinition(compiled(lines(...columns)), {});
    expect(surface.health()).toMatchObject({ status: 'errored' });
    surface.markSaved(sentOf(surface, data, 'title'));
    surface.replaceDefinition(compiled(input('title')), {});
    expect(surface.hasUnsavedChanges()).toBe(false);
    surface.fill({ title: 'sent', lines: rows });

    expect(surface.data()).toMatchObject({ title: 'sent' });
  });

  it('knows the saved secret text of an input that a new definition still has', () => {
    const pass = input('pass', { props: PASSWORD });
    const { surface, form } = openSurface([pass, note]);
    surface.fill({ note: 'n' });
    form.type('pass', 'typed-secret');
    const sent = sentOf(surface, surface.data(), 'pass');

    surface.replaceDefinition(compiled(pass, input('note', { label: 'Note' })), {});
    surface.markSaved(sent);

    expect(surface.hasUnsavedChanges()).toBe(false);
    expect(surface.data()).toEqual({ note: 'n', pass: 'typed-secret' });
  });

  it.each(['x', 'y'])(
    'knows a saved value in a later visit whose record has one, with the `defaultValue` "%s"',
    (defaultValue) => {
      const first = openSurface([input('kind', { defaultValue: 'x' })]);
      first.surface.fill({});
      const sent = allOf(first.surface, first.surface.data());
      const { surface, form } = openSurface([input('kind', { defaultValue })]);
      surface.fill({ kind: 'z' });

      surface.markSaved(sent);
      form.type('kind', 'x');

      expect(surface.hasUnsavedChanges()).toBe(false);
    },
  );

  it('keeps a value secret that became secret after the click', () => {
    const { surface, form } = openSurface([input('pass'), note]);
    surface.fill({ note: 'n' });
    form.type('pass', 'typed-secret');
    const data = surface.data();

    surface.replaceDefinition(compiled(input('pass', { props: PASSWORD }), note), {});
    surface.replaceDefinition(compiled(note), {});
    surface.markSaved(sentOf(surface, data, 'pass'));

    expect(surface.data()).toEqual({ note: 'n' });
  });

  it('keeps a value secret that a step made secret after the click', () => {
    const { surface, form } = openSurface([input('pass'), note]);
    surface.fill({ note: 'n' });
    form.type('pass', 'typed-secret');
    const data = surface.data();

    surface.replaceDefinition(compiled(input('pass'), input('note', { label: 'Note' })), {});
    surface.setProp('pass', 'autocomplete', 'current-password');
    surface.replaceDefinition(compiled(note), {});
    surface.markSaved(sentOf(surface, data, 'pass'));

    expect(surface.data()).toEqual({ note: 'n' });
  });

  it('keeps a value secret that a step made secret before the click', () => {
    const { surface, form } = openSurface([input('pass'), note]);
    surface.fill({ note: 'n' });
    surface.setProp('pass', 'autocomplete', 'current-password');
    form.type('pass', 'typed-secret');
    const data = surface.data();

    surface.replaceDefinition(compiled(note), {});
    surface.markSaved(sentOf(surface, data, 'pass'));

    expect(surface.data()).toEqual({ note: 'n' });
  });

  it.each<[string, Json, (surface: OpenForm) => void]>([
    ['by its props', input('pass', { props: PASSWORD }), () => undefined],
    [
      'by a step',
      input('pass'),
      (surface) => surface.setProp('pass', 'autocomplete', 'current-password'),
    ],
    [
      'by a step of a later definition',
      input('pass'),
      (surface) => {
        surface.replaceDefinition(compiled(input('pass'), input('note', { label: 'Note' })), {});
        surface.setProp('pass', 'autocomplete', 'current-password');
      },
    ],
  ])('gives no text that was secret %s to a later visit', (_what, pass, makeSecret) => {
    const first = openSurface([pass, note]);
    first.surface.fill({ note: 'n' });
    first.form.type('pass', 'typed-secret');
    first.form.type('note', 'typed');
    const data = first.surface.data();
    makeSecret(first.surface);
    const sent = sentOf(first.surface, data, 'pass', 'note');
    const { surface } = openSurface([pass, note], { typedText: first.surface.typedText() });
    surface.fill({ note: 'n' });

    surface.markSaved(sent);
    expect(surface.hasUnsavedChanges()).toBe(false);
    surface.replaceDefinition(compiled(note), {});

    expect(JSON.stringify(surface.data())).not.toContain('typed-secret');
    expect(surface.data()).toMatchObject({ note: 'typed' });
  });

  it('has no unsaved change in a later visit with a secret item of a list', () => {
    const body = [input('codes.0', { props: PASSWORD }), input('codes.1')];
    const first = openSurface(body);
    first.surface.fill({ codes: ['a', 'b'] });
    first.form.type('codes.0', 'typed-secret');
    first.form.type('codes.1', 'typed');
    const sent = allOf(first.surface, first.surface.data());
    const { surface } = openSurface(body, { typedText: first.surface.typedText() });
    surface.fill({ codes: ['a', 'b'] });

    surface.markSaved(sent);

    expect(surface.data()).toEqual({ codes: ['a', 'typed'] });
    expect(surface.hasUnsavedChanges()).toBe(false);
  });

  it('keeps the text that the user typed after the click', () => {
    const { surface, form } = openSurface([input('title'), note]);
    surface.fill({ title: 'old', note: 'n' });
    form.type('title', 'sent');
    const data = surface.data();

    surface.replaceDefinition(compiled(input('title')), {});
    form.type('title', 'later');
    surface.markSaved(sentOf(surface, data, 'title', 'note'));

    expect(surface.data()).toEqual({ title: 'later', note: 'n' });
    expect(surface.typedPaths()).toEqual(['title']);
  });

  it.each<[string, Json[], Json, (form: ShownForm) => void, Json[][], Json]>([
    [
      'an empty text',
      [input('title'), note],
      { title: 'old' },
      (form) => form.type('title', null),
      [[input('title'), input('note', { label: 'Note' })]],
      { title: 'server' },
    ],
    [
      'an empty cell',
      [lines(price)],
      { lines: RECORD_LINES },
      (form) => form.type('price[0]', null),
      [[lines(price), note]],
      { lines: [{ id: 1, name: 'a', price: 7 }] },
    ],
    [
      'an empty row of plain values',
      [tags(), note],
      { tags: ['a', 'b'] },
      (form) => form.type('tag[1]', null),
      [[tags(), input('note', { label: 'Note' })]],
      { tags: ['a', 'server'] },
    ],
    [
      'a row with the old `defaultValue`',
      [tags('x'), note],
      { tags: ['a'] },
      (form) => {
        form.addRow('tags');
        form.type('tag[1]', 'x');
      },
      [[tags('y'), note]],
      { tags: ['a', 'server'] },
    ],
    [
      'the old `defaultValue` over a value of the record',
      [input('kind', { defaultValue: 'x' })],
      { kind: 'a' },
      (form) => form.type('kind', 'x'),
      [[input('kind', { defaultValue: 'y' })]],
      { kind: 'server' },
    ],
    [
      'the old `defaultValue` over a cell of the record',
      [lines(input('lines.items.price', { uid: 'price', defaultValue: 5 }))],
      {
        lines: [
          { id: 1, name: 'a' },
          { id: 2, name: 'b', price: 2 },
        ],
      },
      (form) => {
        form.removeRow('lines', 0);
        form.type('price[0]', 5);
      },
      [[lines(input('lines.items.price', { uid: 'price', defaultValue: 6 }))]],
      { lines: [{ id: 2, name: 'b', price: 7 }] },
    ],
    [
      'a text in place of the old `defaultValue`',
      [input('kind', { defaultValue: 'x' })],
      {},
      (form) => form.type('kind', 'typed'),
      [[input('kind', { defaultValue: 'y' })]],
      { kind: 'server' },
    ],
    [
      'a list whose column came after the click and is gone',
      [note],
      { lines: RECORD_LINES },
      (form) => form.type('note', 'typed'),
      [
        [note, lines(price)],
        [note, repeater('lines', [price], { uid: 'lines' })],
      ],
      { note: 'typed', lines: [{ id: 3, name: 'c', price: 3 }] },
    ],
    [
      'a complete range in place of its end',
      [input('visit.end', { type: 'dateTimePicker' })],
      { visit: { start: '2026-01-01T09:00:00Z', end: '2026-01-02T09:00:00Z' } },
      (form) => form.type('visit.end', '2026-01-03T09:00:00Z'),
      [[input('visit', { type: 'rangePicker' })]],
      { visit: { start: '2026-02-01T09:00:00Z', end: '2026-02-02T09:00:00Z' } },
    ],
    [
      'a complete object whose part is not an input any more',
      [input('address'), input('address.city')],
      { address: { city: 'Paris', zip: '1' } },
      (form) => form.type('address', { city: 'Rome', zip: '2' }),
      [[input('address')]],
      { address: { city: 'Rome', zip: 'server' } },
    ],
  ])('counts %s as saved', (_what, body, record, type, definitions, saved) => {
    const { surface, form } = openSurface(body);
    surface.fill({ note: 'n', ...record });
    type(form);
    const data = surface.data();

    for (const definition of definitions) {
      surface.replaceDefinition(compiled(...definition), {});
    }
    surface.markSaved(allOf(surface, data));
    expect(surface.hasUnsavedChanges()).toBe(false);
    surface.fill({ note: 'n', ...saved });

    expect(surface.data()).toMatchObject(saved);
    expect(surface.hasUnsavedChanges()).toBe(false);
  });

  it('counts a value that a step wrote after the new definition as saved', () => {
    const { surface, form } = openSurface([input('title'), note]);
    surface.fill({ title: 'old', note: 'n' });
    form.type('title', 'typed');
    const data = surface.data();

    surface.replaceDefinition(compiled(note), {});
    surface.replaceDefinition(compiled(input('title'), note), {});
    surface.setData({ title: 'of the step' });
    const written = { title: surface.data() };
    surface.markSaved(surface.sentData(data, { values: [''], lists: [] }, written));
    expect(surface.hasUnsavedChanges()).toBe(false);
    surface.fill({ title: 'server', note: 'n' });

    expect(surface.data()).toEqual({ title: 'server', note: 'n' });
  });

  it('gives a later visit no secret cell of an earlier one', () => {
    const record = { lines: [{ id: 1, name: 'a', pin: null }], note: 'n' };
    const first = openSurface([lines(pin(PASSWORD)), note]);
    first.surface.fill(record);
    first.form.type('pin[0]', 'typed-secret');
    const sent = sentOf(first.surface, first.surface.data(), 'lines.0.pin');
    const { surface } = openSurface([lines(pin({})), note]);
    surface.fill(record);

    surface.markSaved(sent);
    expect(surface.hasUnsavedChanges()).toBe(false);
    surface.replaceDefinition(compiled(lines(), note), {});

    expect(JSON.stringify(surface.data())).not.toContain('typed-secret');
  });

  it('leaves a cell that comes back in a later visit to the reload', () => {
    const first = openSurface([lines(price)]);
    first.surface.fill({ lines: RECORD_LINES });
    first.form.type('price[0]', 9);
    const data = first.surface.data();
    const sent = sentOf(first.surface, data, 'lines.0.price');
    const { surface } = openSurface([lines(price)], { typedText: first.surface.typedText() });
    surface.fill({ lines: RECORD_LINES });

    surface.replaceDefinition(compiled(lines()), {});
    surface.replaceDefinition(compiled(lines(price)), {});
    surface.markSaved(sent);
    expect(surface.hasUnsavedChanges()).toBe(false);
    surface.fill(data);

    expect(surface.data()).toEqual(data);
    expect(surface.hasUnsavedChanges()).toBe(false);
  });
});
