import { afterEach, describe, expect, it, vi } from 'vitest';
import type { JsonObject } from '../../format/json-value.js';
import { openSurface } from '../testing/open-surface.js';
import { input, type Json, repeater } from '../testing/widgets.js';

const BODY: Json[] = [
  input('name'),
  input('notes'),
  repeater('lines', [input('lines.items.price'), input('lines.items.count')]),
];

const RECORD: JsonObject = {
  name: 'Ada',
  notes: 'old',
  lines: [
    { id: 1, price: '5', count: '1' },
    { id: 2, price: '6', count: '1' },
  ],
};

function openRecord(record = RECORD) {
  const app = openSurface(BODY);
  app.surface.fill(record);
  return {
    ...app,
    /** Saves a part, as a request does, and gives the page after a reload of the record. */
    saveAndLoad(before: JsonObject, values: string[], loaded = record) {
      app.surface.markSaved(app.surface.sentData(before, { values, lists: [] }, {}));
      app.surface.fill(loaded);
      return app.surface.data();
    },
  };
}

describe('the data that a request sent', () => {
  it('keeps the text of an input that was not sent as an unsaved change', () => {
    const { surface, form, saveAndLoad } = openRecord();
    form.type('name', 'Eve');
    form.type('notes', 'long');

    const after = saveAndLoad(surface.data(), ['name'], { ...RECORD, name: 'Eve!' });

    expect(after).toMatchObject({ name: 'Eve!', notes: 'long' });
    expect(surface.hasUnsavedChanges()).toBe(true);
  });

  it('has a key only for a sent value', () => {
    const { surface } = openRecord();
    expect(surface.sentData(surface.data(), { values: ['name'], lists: [] }, {})).toEqual({
      name: 'Ada',
    });
    expect(surface.sentData(surface.data(), { values: [], lists: [] }, {})).toEqual({});
    expect(surface.sentData(surface.data(), { values: [''], lists: [] }, {})).toEqual(RECORD);
  });

  it('has the sent part of a group, and no group with nothing in it', () => {
    const { surface } = openSurface(
      ['address.city', 'address.zip', 'phone.home', 'tags.0', 'tags.1'].map((path) => input(path)),
    );
    const data = { address: { city: 'Berlin', zip: '10115' }, phone: { home: '1' }, tags: [1, 2] };
    surface.fill(data);

    const sent = surface.sentData(data, { values: ['address.city', 'tags.1'], lists: [] }, {});

    expect(sent).toEqual({ address: { city: 'Berlin' }, tags: [undefined, 2] });
    expect(Array.isArray(sent['tags'])).toBe(true);
  });

  it('has the rows of each sent list of a row, and an empty row for a row with no sent value', () => {
    const { surface } = openSurface([
      repeater('teams', [repeater('teams.items.devs', [input('teams.items.devs.items.name')])]),
    ]);
    const data = { teams: [{ devs: [{ name: 'Ada' }, { name: 'Eve' }] }] };
    surface.fill(data);

    const sentOf = (values: string[], ...lists: string[]) =>
      surface.sentData(data, { values, lists }, {});

    expect(sentOf([], 'teams')).toEqual({ teams: [{}] });
    expect(sentOf([], 'teams', 'teams.0.devs')).toEqual({ teams: [{ devs: [{}, {}] }] });
    expect(sentOf(['teams.0.devs.0.name'], 'teams')).toEqual({
      teams: [{ devs: [{ name: 'Ada' }] }],
    });
  });

  it('counts the complete data and a complete list as saved', () => {
    for (const values of [[''], ['lines', 'name']]) {
      const { surface, form } = openRecord();
      form.type('name', 'Eve');
      form.removeRow('lines', 0);
      form.type('lines.items.price[0]', '7');

      surface.markSaved(surface.sentData(surface.data(), { values, lists: [] }, {}));

      expect(surface.hasUnsavedChanges()).toBe(false);
    }
  });

  it('counts only the sent input of a row as saved', () => {
    const { surface, form, saveAndLoad } = openRecord();
    form.type('lines.items.price[1]', '7');
    form.type('lines.items.count[1]', '2');
    form.type('lines.items.price[0]', '7');

    const after = saveAndLoad(surface.data(), ['lines.1.price'], {
      ...RECORD,
      lines: [
        { id: 1, price: '5', count: '1' },
        { id: 2, price: '7.00', count: '1' },
      ],
    });

    expect(after['lines']).toEqual([
      { id: 1, price: '7', count: '1' },
      { id: 2, price: '7.00', count: '2' },
    ]);
  });

  it('keeps an input of another row that the user emptied as an unsaved change', () => {
    const { surface, form } = openRecord();
    form.type('lines.items.price[0]', undefined);
    form.type('lines.items.price[1]', '7');
    const before = surface.data();

    surface.markSaved(surface.sentData(before, { values: ['lines.1.price'], lists: [] }, {}));

    expect(surface.hasUnsavedChanges()).toBe(true);
  });

  it('leaves a row as an unsaved change when the start values have no such list', () => {
    const { surface, form } = openRecord({ name: 'Ada' });
    form.type('lines', [{ price: '5' }]);
    const before = surface.data();

    surface.markSaved(surface.sentData(before, { values: ['lines.0.price'], lists: [] }, {}));

    expect(surface.hasUnsavedChanges()).toBe(true);
  });

  it('keeps a text that the user typed in a row after the request started', () => {
    for (const values of [['lines.1.price'], ['lines.1']]) {
      const { surface, form } = openRecord();
      form.type('lines.items.price[1]', '7');
      const sent = surface.sentData(surface.data(), { values, lists: [] }, {});
      form.type('lines.items.price[1]', '8');

      surface.markSaved(sent);

      expect(surface.hasUnsavedChanges()).toBe(true);
      form.type('lines.items.price[1]', '7');
      expect(surface.hasUnsavedChanges()).toBe(false);
    }
  });

  it('counts a complete row as saved, and no other row', () => {
    const { surface, form } = openRecord();
    form.type('lines.items.price[1]', '7');
    form.type('lines.items.count[1]', '2');
    surface.markSaved(surface.sentData(surface.data(), { values: ['lines.1'], lists: [] }, {}));
    expect(surface.hasUnsavedChanges()).toBe(false);

    form.type('lines.items.price[0]', '9');
    surface.markSaved(surface.sentData(surface.data(), { values: ['lines.1'], lists: [] }, {}));
    expect(surface.hasUnsavedChanges()).toBe(true);
  });

  it('does not count an input as saved for a part of its value', () => {
    const { surface, form } = openRecord({ ...RECORD, notes: { from: 1, to: 2 } });
    form.type('notes', { from: 3, to: 4 });

    const sent = surface.sentData(surface.data(), { values: ['notes.from'], lists: [] }, {});
    surface.markSaved(sent);

    expect(sent).toEqual({});
    expect(surface.hasUnsavedChanges()).toBe(true);
    form.type('notes', { from: 1, to: 2 });
    expect(surface.hasUnsavedChanges()).toBe(false);
  });

  describe('with one value of each row', () => {
    const PRICES = {
      values: ['lines.0.price', 'lines.1.price', 'lines.2.price'],
      lists: ['lines'],
    };

    it('counts a new row as saved, so a second save sends it one time', () => {
      const { surface, form } = openRecord();
      form.addRow('lines');
      form.type('lines.items.price[2]', '7');
      surface.markSaved(surface.sentData(surface.data(), PRICES, {}));
      expect(surface.hasUnsavedChanges()).toBe(false);

      const loaded = [...(RECORD['lines'] as Json[]), { id: 3, price: '7', count: '0' }];
      surface.fill({ ...RECORD, lines: loaded });

      expect(surface.data()['lines']).toEqual(loaded);
    });

    it('keeps the text of each other input of a row', () => {
      const { surface, form } = openRecord();
      form.addRow('lines');
      form.type('lines.items.price[2]', '7');
      form.type('lines.items.count[1]', '4');
      const sent = surface.sentData(surface.data(), PRICES, {});
      surface.markSaved(sent);

      expect(sent).toEqual({
        lines: [{ id: 1, price: '5' }, { id: 2, price: '6' }, { price: '7' }],
      });
      expect(surface.hasUnsavedChanges()).toBe(true);
      surface.fill(RECORD);
      expect((surface.data()['lines'] as Json[])[1]).toEqual({ id: 2, price: '6', count: '4' });
    });
  });

  it('finds the row by its `id` after the user removed the row above it', () => {
    const { surface, form } = openRecord();
    form.type('lines.items.price[1]', '7');
    const before = surface.data();
    form.removeRow('lines', 0);
    surface.markSaved(surface.sentData(before, { values: ['lines.1.price'], lists: [] }, {}));
    expect(surface.hasUnsavedChanges()).toBe(true);

    // The list of the start values has both rows again, and the price is the saved one.
    surface.setData({
      lines: [
        { id: 1, price: '5', count: '1' },
        { id: 2, price: '7', count: '1' },
      ],
    });

    expect(surface.hasUnsavedChanges()).toBe(false);
  });

  describe('with an hour that the clock leaves out', () => {
    // The data has 03:30, which is another text than the one in the input.
    const TYPED = '2026-03-29T02:30:00';

    afterEach(() => {
      vi.unstubAllEnvs();
    });

    it.each<[string, string, string[]]>([
      ['outside of the rows', 'at', ['at']],
      ['in a row', 'visits.items.at[1]', ['visits.1.at']],
      ['in a complete row', 'visits.items.at[1]', ['visits.1']],
    ])('counts it as saved %s', (_name, uid, values) => {
      vi.stubEnv('TZ', 'Europe/Madrid');
      expect(new Date(TYPED).getHours()).toBe(3);
      const picker = (path: string) => input(path, { type: 'dateTimePicker' });
      const { surface, form } = openSurface([
        picker('at'),
        repeater('visits', [picker('visits.items.at'), input('visits.items.note')]),
      ]);
      const visit = { at: '2026-01-05T09:00:00Z', note: '' };
      surface.fill({ at: visit.at, visits: [visit, visit] });
      form.type(uid, TYPED);
      expect(surface.hasUnsavedChanges()).toBe(true);

      surface.markSaved(surface.sentData(surface.data(), { values, lists: [] }, {}));

      expect(surface.hasUnsavedChanges()).toBe(false);
      form.type('visits.items.note[0]', 'x');
      surface.markSaved(surface.sentData(surface.data(), { values, lists: [] }, {}));
      expect(surface.hasUnsavedChanges()).toBe(true);
    });
  });

  it('counts the value of its own row as saved in a list with no `id`', () => {
    const { surface, form } = openRecord({ lines: [{ price: '5' }, { price: '6' }] });
    form.type('lines.items.price[0]', '7');
    form.type('lines.items.price[1]', '8');

    surface.markSaved(
      surface.sentData(surface.data(), { values: ['lines.0.price'], lists: [] }, {}),
    );
    form.type('lines.items.price[1]', '6');

    expect(surface.hasUnsavedChanges()).toBe(false);
  });

  it('finds a row of a list in a group and of a list in another row', () => {
    const { surface, form } = openSurface([
      repeater('order.lines', [input('order.lines.items.price')]),
      repeater('teams', [repeater('teams.items.devs', [input('teams.items.devs.items.name')])]),
    ]);
    const recordWith = (price: string, name: string) => ({
      order: {
        lines: [
          { id: 1, price: '5' },
          { id: 2, price },
        ],
      },
      teams: [
        { id: 1, devs: [{ id: 1, name: 'Ada' }] },
        {
          id: 2,
          devs: [
            { id: 1, name: 'Eve' },
            { id: 2, name },
          ],
        },
      ],
    });
    surface.fill(recordWith('6', 'Joe'));
    form.type('order.lines.items.price[1]', '7');
    form.removeRow('teams', 0);
    form.type('teams.items.devs.items.name[0][1]', 'Zoe');
    const values = ['order.lines.1.price', 'teams.0.devs.1.name'];
    surface.markSaved(surface.sentData(surface.data(), { values, lists: [] }, {}));

    // The start values have both teams, so the page has no change when it shows them again.
    surface.setData(recordWith('7', 'Zoe'));

    expect(surface.hasUnsavedChanges()).toBe(false);
  });

  it('has no value that no input edits, except in a row', () => {
    const { surface } = openRecord();
    const before = { ...surface.data(), total: 5 };
    expect(surface.sentData(before, { values: ['name'], lists: [] }, {})).toEqual({ name: 'Ada' });
  });

  it('finds the row in the start values by its `id`', () => {
    const { surface, form } = openRecord();
    form.removeRow('lines', 0);
    form.type('lines.items.price[0]', '7');
    surface.markSaved(
      surface.sentData(surface.data(), { values: ['lines.0.price'], lists: [] }, {}),
    );

    const [first, second] = RECORD['lines'] as Json[];
    surface.setData({ lines: [first, { ...second, price: '7' }] });

    expect(surface.hasUnsavedChanges()).toBe(false);
  });

  it('does not count a value as saved in a row with no `id` whose place is new', () => {
    const rows = ['a', 'b'].map((code, index) => ({ code, price: String(index) }));
    const { surface, form } = openRecord({ lines: rows });
    form.type('lines', [rows[1], rows[0]]);
    form.type('lines.items.price[0]', '7');
    surface.markSaved(
      surface.sentData(surface.data(), { values: ['lines.0.price'], lists: [] }, {}),
    );

    form.type('lines', [{ ...rows[0], price: '7' }, rows[1]]);
    expect(surface.hasUnsavedChanges()).toBe(true);
  });

  it('leaves a row that nothing names as an unsaved change', () => {
    const withNoId = { lines: [{ price: '5' }, { price: '6' }] };
    const { surface, form } = openRecord(withNoId);
    form.addRow('lines');
    form.type('lines.items.price[2]', '7');
    surface.markSaved(
      surface.sentData(surface.data(), { values: ['lines.2.price'], lists: [] }, {}),
    );
    expect(surface.hasUnsavedChanges()).toBe(true);
  });

  describe('with a value that code wrote', () => {
    it('counts it as saved', () => {
      const { surface } = openRecord();
      const before = surface.data();
      surface.setData({ notes: 'sent' });

      const written = { notes: surface.data() };
      surface.markSaved(surface.sentData(before, { values: [], lists: [] }, written));

      expect(surface.hasUnsavedChanges()).toBe(false);
    });

    it('does not count it when the user typed over it', () => {
      const { surface, form } = openRecord();
      const before = surface.data();
      surface.setData({ notes: 'sent' });
      const written = { notes: surface.data() };
      form.type('notes', 'mine');

      expect(surface.sentData(before, { values: [''], lists: [] }, written)).toEqual(RECORD);
      surface.markSaved(surface.sentData(before, { values: [''], lists: [] }, written));

      expect(surface.hasUnsavedChanges()).toBe(true);
    });
  });
});

describe('the name of the record on a form', () => {
  it('is another one after each time when the source lost its data', () => {
    const { surface } = openSurface(BODY);
    const first = surface.recordKey();
    surface.fill(RECORD);
    surface.fill({ ...RECORD, name: 'Eve' });
    expect(surface.recordKey()).toBe(first);

    surface.clear();
    const second = surface.recordKey();
    surface.fill(RECORD);
    surface.clear();

    expect(new Set([first, second, surface.recordKey()]).size).toBe(3);
  });
});
