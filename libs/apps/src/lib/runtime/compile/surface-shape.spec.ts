import { describe, expect, it } from 'vitest';
import { CATALOG } from '../testing/spec-catalog.js';
import { input, repeater, text } from '../testing/widgets.js';
import { inputShapeAt, makesTooManyWidgets, rowPathsOf, shapeOfSurface } from './surface-shape.js';

const NESTED_BODY = [
  text('title', 'Teams'),
  repeater('teams', [
    input('teams.items.name'),
    repeater('teams.items.people', [input('teams.items.people.items')]),
  ]),
];

function shape(body: any[]) {
  return shapeOfSurface(body, CATALOG);
}

describe('inputShapeAt', () => {
  const data = { teams: [{ name: 'A', people: ['Ada'] }], stay: { start: 'x' } };

  it.each([
    ['teams', true],
    ['teams.0', false],
    ['teams.0.name', true],
    ['teams.1.name', false],
    ['teams.items.name', false],
    ['teams.0.people', true],
    ['teams.0.people.0', true],
    ['teams.0.people.1', false],
    ['teams.00.name', false],
    ['teams.0.people.length', false],
    ['teams.0.age', false],
    ['stay', true],
    ['stay.start', false],
    ['', false],
    ['__proto__.name', false],
  ])('says if %s is an input of the page', (path, isInput) => {
    const found = inputShapeAt(
      shape([...NESTED_BODY, input('stay', { type: 'rangePicker' })]),
      path,
      data,
    );

    expect(found !== undefined).toBe(isInput);
  });

  it.each([{}, { teams: null }, { teams: { 0: { name: 'A' } } }])(
    'finds no input of a row when the data %j has no list',
    (data) => {
      expect(inputShapeAt(shape(NESTED_BODY), 'teams.0.name', data)).toBeUndefined();
    },
  );

  it('finds two inputs of one object, on the page and in a row', () => {
    const page = shape([
      input('address.street'),
      input('address.city'),
      repeater('teams', [input('teams.items.address.street'), input('teams.items.address.city')]),
    ]);
    const found = (path: string) => inputShapeAt(page, path, { teams: [{}] })?.isInput;

    expect(
      ['address.street', 'address.city', 'teams.0.address.street', 'teams.0.address.city'].map(
        found,
      ),
    ).toEqual([true, true, true, true]);
    expect([found('address'), found('teams.0.address')]).toEqual([undefined, undefined]);
  });

  describe('with inputs at a fixed index of a repeater', () => {
    const page = shape([
      repeater('teams', [input('teams.items.name'), input('teams.items.address.city')]),
      input('teams.0.code'),
      input('teams.0.name', { props: { autocomplete: 'one-time-code' } }),
      input('teams.0.address.zip'),
      repeater('teams.0.people', [input('teams.0.people.items.age')]),
    ]);
    const team = { people: [{}, {}] };

    it.each([
      ['teams.0.code', true],
      ['teams.0.name', true],
      ['teams.0.address.city', true],
      ['teams.0.address.zip', true],
      ['teams.0.people.1.age', true],
      ['teams.0.people.2.age', false],
      ['teams.1.name', true],
      ['teams.1.code', false],
      ['teams.1.people.1.age', false],
    ])('says if %s is an input', (path, isInput) => {
      expect(inputShapeAt(page, path, { teams: [team, team] }) !== undefined).toBe(isInput);
    });

    it('finds them when the list has no row', () => {
      expect(inputShapeAt(page, 'teams.0.code', { teams: [] })).toBeDefined();
      expect(inputShapeAt(page, 'teams.0.address.city', { teams: [] })).toBeUndefined();
    });

    it('knows the rows of a repeater at a fixed index', () => {
      expect(rowPathsOf(page, 'teams.0.people.1.age')).toEqual(['teams.0', 'teams.0.people.1']);
      expect(rowPathsOf(page, 'teams.1.people.1.age')).toEqual(['teams.1']);
    });
  });

  it('finds the inputs of two repeaters with one path', () => {
    const page = shape([
      repeater('lines', [input('lines.items.a')]),
      repeater('lines', [input('lines.items.b')], { uid: 'again' }),
    ]);

    expect(inputShapeAt(page, 'lines.0.a', { lines: [{}] })?.isInput).toBe(true);
    expect(inputShapeAt(page, 'lines.0.b', { lines: [{}] })?.isInput).toBe(true);
  });

  it('knows the date with a time and the secret of one of two inputs with one path', () => {
    const page = shape([
      input('at', { type: 'dateTimePicker' }),
      input('at', { uid: 'text', props: { autocomplete: 'one-time-code' } }),
    ]);

    expect(inputShapeAt(page, 'at', {})).toMatchObject({ dateTime: 'value', isSecret: true });
  });

  it('knows a secret input by the catalog, and one of two inputs at one place of a row', () => {
    const catalog = { ...CATALOG, pin: { kind: 'input', events: [], sensitive: true } } as const;
    const body: any[] = [
      input('code', { type: 'pin' }),
      input('note'),
      repeater('cards', [input('cards.items.holder.name')]),
      input('cards.0.holder', { type: 'pin' }),
      input('cards.0.holder.city'),
    ];
    const page = shapeOfSurface(body, catalog);
    const data = { cards: [{}, {}] };

    expect(inputShapeAt(page, 'code', data)?.isSecret).toBe(true);
    expect(inputShapeAt(page, 'note', data)?.isSecret).toBe(false);
    expect(inputShapeAt(page, 'cards.0.holder', data)?.isSecret).toBe(true);
    expect(inputShapeAt(page, 'cards.1.holder.name', data)?.isSecret).toBe(false);
  });

  it('gives the form of a date with a time', () => {
    const page = shape([
      repeater('visits', [input('visits.items.at', { type: 'dateTimePicker' })]),
    ]);

    expect(inputShapeAt(page, 'visits.0.at', { visits: [{}] })?.dateTime).toBe('value');
  });
});

describe('makesTooManyWidgets', () => {
  // One layout around the page, the text and the repeater. A row has a layout, an input and a
  // repeater, and each person has a layout and an input.
  const teams = (people: number[]) => ({
    teams: people.map((count) => ({ people: Array.from({ length: count }, () => 'x') })),
  });

  it.each([
    [{}, 3],
    [teams([]), 3],
    [teams([0]), 6],
    [teams([2, 3]), 3 + 2 * 3 + 5 * 2],
  ])('counts the widgets of each row and of the rows in it', (data, count) => {
    const page = shape(NESTED_BODY);

    expect(makesTooManyWidgets(page, data, count)).toBe(false);
    expect(makesTooManyWidgets(page, data, count - 1)).toBe(true);
  });

  it('counts the rows of a first value of the document while the data has no list', () => {
    const page = shape([repeater('lines', [input('lines.items.a')], { defaultValue: [{}, {}] })]);

    expect(makesTooManyWidgets(page, {}, 5)).toBe(true);
    expect(makesTooManyWidgets(page, {}, 6)).toBe(false);
    expect(makesTooManyWidgets(page, { lines: [] }, 2)).toBe(false);
  });

  it('counts no row of a first value for a list that is `null`', () => {
    const page = shape([repeater('lines', [input('lines.items.a')], { defaultValue: [{}, {}] })]);

    expect(makesTooManyWidgets(page, { lines: null }, 2)).toBe(false);
  });

  it('counts the rows of a repeater in an object, and of two repeaters with one path', () => {
    const inObject = shape([repeater('order.lines', [input('order.lines.items.a')])]);
    const twoTimes = shape([
      repeater('lines', [input('lines.items.a')]),
      repeater('lines', [input('lines.items.b')], { uid: 'again' }),
    ]);

    expect(makesTooManyWidgets(inObject, { order: { lines: [{}, {}] } }, 5)).toBe(true);
    expect(makesTooManyWidgets(inObject, { order: { lines: [{}, {}] } }, 6)).toBe(false);
    expect(makesTooManyWidgets(twoTimes, { lines: [{}] }, 6)).toBe(true);
    expect(makesTooManyWidgets(twoTimes, { lines: [{}] }, 7)).toBe(false);
  });

  it('counts a layout of the page and the widgets in it', () => {
    const group = { kind: 'layout', type: 'stack', uid: 'g', children: [input('a'), input('b')] };

    expect(makesTooManyWidgets(shape([group]), {}, 3)).toBe(true);
    expect(makesTooManyWidgets(shape([group]), {}, 4)).toBe(false);
  });

  it('counts a widget of a row by its keys and by the size of its first value', () => {
    const keys = (count: number) =>
      Object.fromEntries(Array.from({ length: count }, (_, index) => [`key${index}`, 'x']));
    const rowWith = (more: any) => shape([repeater('lines', [input('lines.items.a', more)])]);
    const lines = { lines: Array.from({ length: 10 }, () => ({})) };

    // The layout of the page, the repeater, and for each row a layout and an input.
    expect(makesTooManyWidgets(rowWith({}), lines, 22)).toBe(false);
    for (const more of [
      { props: keys(200) },
      { defaultValue: Array.from({ length: 200 }, () => 1) },
      { defaultValue: { deep: [keys(200)] } },
    ]) {
      expect(makesTooManyWidgets(rowWith(more), lines, 22 + 19)).toBe(true);
      expect(makesTooManyWidgets(rowWith(more), lines, 22 + 20)).toBe(false);
    }
    // The form makes the widget of the page one time.
    expect(makesTooManyWidgets(shape([input('a', { props: keys(200) })]), {}, 2)).toBe(false);
  });

  it('reads no row of a list that is over the limit', () => {
    let reads = 0;
    const row = {
      get people() {
        reads += 1;
        return [];
      },
    };

    const isTooMany = makesTooManyWidgets(
      shape(NESTED_BODY),
      { teams: Array.from({ length: 101 }, () => row) },
      100,
    );

    expect(isTooMany).toBe(true);
    expect(reads).toBe(0);
  });
});
