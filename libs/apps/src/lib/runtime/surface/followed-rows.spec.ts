import { describe, expect, it } from 'vitest';
import { openSurface } from '../testing/open-surface.js';
import { input, type Json, repeater } from '../testing/widgets.js';
import { compileSurface } from '../compile/compile-surface.js';
import { CATALOG } from '../testing/spec-catalog.js';
import { createRowFollower, GONE_ROW } from './followed-rows.js';

const LINES = repeater('lines', [input('lines.items.product'), input('lines.items.count')]);
const TEAMS = repeater('teams', [
  input('teams.items.name'),
  repeater('teams.items.devs', [input('teams.items.devs.items.name')]),
]);

const rowAt = (path: string) => ({ index: 0, indexes: [], path });

function openForm(body: Json[], data: Json) {
  const opened = openSurface(body, { data });
  return {
    ...opened,
    /** Follows the row at a path. The function gives the path of now, or `gone`. */
    follow(path: string, owner = 'find') {
      const row = opened.surface.rows.follow(rowAt(path), owner);
      return () => row.now().path.replaceAll(String(GONE_ROW), 'gone');
    },
  };
}
const openLines = (...lines: Json[]) => openForm([LINES], { lines });

const [pen, ink, cap] = ['pen', 'ink', 'cap'].map((product) => ({ product }));

describe('a followed row', () => {
  it('has its complete place, also in a repeater of a repeater', () => {
    const { surface, form } = openForm([TEAMS], {
      teams: [{ name: 'a' }, { name: 'b', devs: [{ name: 'x' }, { name: 'y' }] }],
    });
    const row = surface.rows.follow(rowAt('teams.1.devs.1'), 'find');

    form.removeRow('teams', 0);

    expect(row.now()).toEqual({ index: 1, indexes: [0, 1], path: 'teams.0.devs.1' });
  });

  describe('when the user changes the rows', () => {
    it.each<[string, number, string]>([
      ['above it moves it', 0, 'lines.0'],
      ['below it leaves it there', 2, 'lines.1'],
      ['with its own index removes it', 1, 'lines.gone'],
    ])('the removal of a row %s', (_name, removedIndex, path) => {
      const { form, follow } = openLines(pen, ink, cap);
      const now = follow('lines.1');

      form.removeRow('lines', removedIndex);

      expect(now()).toBe(path);
    });

    it.each([-1, 0.5, Number.NaN])('stays for a removal with the index %d', (index) => {
      const { surface, follow } = openLines(pen, ink);
      const now = follow('lines.1');

      surface.store.dispatch({
        type: 'SET_WIDGET_DATA',
        payload: { path: 'lines', data: [pen, ink], rowChange: { type: 'removed', index } },
      });

      expect(now()).toBe('lines.1');
    });

    it('moves a row whose text changed, and a row beside an equal one', () => {
      const { form, follow } = openLines(pen, pen, pen);
      const now = follow('lines.1');

      form.removeRow('lines', 0);
      form.type('lines.items.product[0]', 'ink');
      form.addRow('lines');

      expect(now()).toBe('lines.0');
    });

    it('stays gone when another row comes to its index', () => {
      const { form, follow } = openLines(pen, ink);
      const now = follow('lines.1');

      form.removeRow('lines', 1);
      form.addRow('lines');
      form.type('lines.items.product[1]', 'ink');
      form.removeRow('lines', 0);

      expect(now()).toBe('lines.gone');
    });

    it('goes with the outer row, and stays in it while only the inner row goes', () => {
      const team = (...names: string[]) => ({ devs: names.map((name) => ({ name })) });
      const { form, follow } = openForm([TEAMS], { teams: [team(), team('x', 'y'), team('z')] });
      const [first, second, third] = ['teams.1.devs.0', 'teams.1.devs.1', 'teams.2.devs.0'].map(
        (path) => follow(path),
      );

      form.removeRow('teams.items.devs[1]', 0);
      expect([first(), second(), third()]).toEqual([
        'teams.1.devs.gone',
        'teams.1.devs.0',
        'teams.2.devs.0',
      ]);
      form.removeRow('teams', 0);
      expect([first(), second(), third()]).toEqual([
        'teams.0.devs.gone',
        'teams.0.devs.0',
        'teams.1.devs.0',
      ]);
      form.removeRow('teams', 0);
      expect([first(), second(), third()]).toEqual([
        'teams.gone.devs.gone',
        'teams.gone.devs.0',
        'teams.0.devs.0',
      ]);
    });
  });

  describe('when the list gets new data', () => {
    const [one, two, three] = [1, 2, 3].map((id) => ({ id, product: 'pen' }));

    it.each<[string, Json[], Json[], string]>([
      ['follows an `id` to another index', [one, two], [two, one], 'lines.1'],
      ['follows an `id` with another text', [one, two], [{ ...one, product: 'x' }], 'lines.0'],
      ['ends when no row has the `id`', [one, two], [three, two], 'lines.gone'],
      ['ends when two rows had the `id`', [one, one], [one, three], 'lines.gone'],
      ['ends when two rows have the `id` now', [one, two], [one, one, two], 'lines.gone'],
      ['follows an `id` beside two other rows with one', [one, two, two], [two, one], 'lines.1'],
      ['stays with no `id` when its row is the same', [pen, ink], [pen, cap], 'lines.0'],
      ['stays when a new row comes at the end', [pen, pen], [pen, pen, ink], 'lines.0'],
      ['ends with no `id` in another order', [pen, ink], [ink, pen], 'lines.gone'],
      ['ends with no `id` and another text', [pen, ink], [cap, ink], 'lines.gone'],
      ['ends with no `id` beside an equal row', [pen, pen, ink], [pen, ink], 'lines.gone'],
      ['ends when its row has an `id` now', [pen, ink], [{ ...pen, id: 4 }, ink], 'lines.gone'],
      ['ends in an empty list', [pen], [], 'lines.gone'],
      ['ends for an empty row that is not there', [{}], [], 'lines.gone'],
      ['ends for an empty row in a shorter list', [{}, pen], [], 'lines.gone'],
    ])('%s', (_name, lines, newLines, path) => {
      const ways: ((opened: ReturnType<typeof openLines>) => void)[] = [
        ({ surface }) => surface.fill({ lines: newLines }),
        ({ surface }) => surface.setData({ lines: newLines }),
        ({ form }) => form.type('lines', newLines),
      ];
      const paths = ways.map((write) => {
        const opened = openLines(...lines);
        const now = opened.follow('lines.0');
        write(opened);
        return now();
      });

      expect(paths).toEqual([path, path, path]);
    });

    it.each([null, {}, 'a text'])('ends when the value of the list is %j', (value) => {
      const { surface, follow } = openLines(one, two);
      const now = follow('lines.1');

      surface.setData({ lines: value });

      expect(now()).toBe('lines.gone');
    });

    it('takes no `id` that the user can edit', () => {
      const { surface, follow } = openForm(
        [repeater('lines', [input('lines.items.id'), input('lines.items.product')])],
        { lines: [{ id: '1', product: 'pen' }, { id: '2' }] },
      );
      const now = follow('lines.0');

      surface.setData({ lines: [{ id: '2' }, { id: '1', product: 'pen' }] });

      expect(now()).toBe('lines.gone');
    });

    it('follows the outer row and the inner one', () => {
      const team = (id: number, ...devs: number[]) => ({
        id,
        devs: devs.map((dev) => ({ id: dev })),
      });
      const { surface, follow } = openForm([TEAMS], { teams: [team(1, 5), team(2, 5, 6)] });
      const now = follow('teams.1.devs.1');

      surface.fill({ teams: [team(2, 6, 5), team(1, 6)] });

      expect(now()).toBe('teams.0.devs.0');
    });

    it('stays when a step writes a value inside its row or somewhere else', () => {
      const { surface, follow } = openForm([LINES, input('name')], { lines: [pen, pen] });
      const now = follow('lines.1');

      surface.setData({ 'lines.1.product': 'ink', 'lines.0.count': '2', name: 'Ada' });

      expect(now()).toBe('lines.1');
    });

    it('moves it when a step writes the list together with another input', () => {
      const { surface, follow } = openForm([LINES, input('name')], { lines: [one, two] });
      const now = follow('lines.0');

      surface.setData({ name: 'Ada', lines: [two, one] });

      expect(now()).toBe('lines.1');
    });

    it('ends when the form gets another record', () => {
      const { surface, follow } = openLines(one);
      const now = follow('lines.0');

      surface.clear();
      surface.fill({ lines: [one] });

      expect(now()).toBe('lines.gone');
    });
  });
});

describe('createRowFollower', () => {
  const { shape } = compileSurface({ body: [LINES] }, CATALOG, false);

  it('stays gone after each later definition, with its repeater or not', () => {
    const { surface } = openLines(pen, ink);
    const row = surface.rows.follow(rowAt('lines.1'), 'find');

    for (const body of [[input('note')], [input('note'), input('more')], [LINES]]) {
      surface.replaceDefinition(compileSurface({ body }, CATALOG, false), {});

      expect(row.now()).toMatchObject({ index: GONE_ROW, indexes: [GONE_ROW] });
    }
  });

  it('gives one object for one row, and another key for each row', () => {
    const rows = createRowFollower(shape);
    const first = rows.follow(rowAt('lines.0'), 'find');

    expect(rows.follow(rowAt('lines.0'), 'pay')).toBe(first);
    expect(rows.follow(rowAt('lines.1'), 'find').key).not.toBe(first.key);
    rows.removeRow('lines', 0);
    expect(rows.follow(rowAt('lines.0'), 'find').key).not.toBe(first.key);
  });

  it.each([
    ['pay', 'find', 1],
    ['find', 'pay', 2],
  ])('follows a row until each owner released it, `%s` before `%s`', (first, second, count) => {
    const rows = createRowFollower(shape);
    rows.follow(rowAt('lines.0'), 'find');
    rows.follow(rowAt('lines.0'), 'pay');
    rows.follow(rowAt('lines.1'), 'pay');
    expect(rows.count()).toBe(2);

    rows.release(first);
    expect(rows.count()).toBe(count);
    rows.release(second);
    expect(rows.count()).toBe(0);
  });

  it('compares two lists one time for all rows', () => {
    const { shape } = compileSurface({ body: [LINES] }, CATALOG, false);
    let reads = 0;
    const listOf = (length: number) =>
      Array.from({ length }, (_, index) => ({
        get product() {
          reads += 1;
          return `product ${index}`;
        },
      }));
    const rows = createRowFollower(shape);
    for (let index = 0; index < 100; index += 1) {
      rows.follow(rowAt(`lines.${index}`), 'find');
    }

    rows.write({ lines: listOf(100) }, { lines: listOf(101) });

    expect(reads).toBeLessThan(1_000);
  });
});
