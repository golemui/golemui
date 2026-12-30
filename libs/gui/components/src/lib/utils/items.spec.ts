import { describe, expect, it } from 'vitest';
import { ValueText } from './items';

const people = [
  { label: 'Ada', value: 'c1' },
  { label: 'Bob', value: 'c2' },
];

describe('ValueText', () => {
  it('gives the label of the item that holds the value', () => {
    expect(new ValueText().of('c2', people, {})).toBe('Bob');
    expect(new ValueText().of('Rome', ['Oslo', 'Rome'], {})).toBe('Rome');
    expect(new ValueText().of('c1', [{ template: { label: 'Ada' }, value: 'c1' }], {})).toBe('Ada');
  });

  it('reads the keys that the fields name', () => {
    const fields = { labelField: 'name', valueField: 'id' };
    expect(new ValueText().of(7, [{ id: 7, name: 'Seven' }], fields)).toBe('Seven');
  });

  it('reads `label` and `value` when a definition has `null` for the keys', () => {
    const fields = { labelField: null, valueField: null } as never;
    expect(new ValueText().of('c2', people, fields)).toBe('Bob');
  });

  it('gives an empty text for no value, and the label of an item with the value null', () => {
    const items = [{ label: 'Without a value' }, { label: 'Nobody', value: null }];
    expect(new ValueText().of(undefined, items, {})).toBe('');
    expect(new ValueText().of(null, items, {})).toBe('Nobody');
    expect(new ValueText().of(null, people, {})).toBe('');
  });

  it('gives the value itself when no item holds it, or when its item has no label', () => {
    expect(new ValueText().of('c9', people, {})).toBe('c9');
    expect(new ValueText().of(0, undefined, {})).toBe('0');
    expect(new ValueText().of('c1', [{ value: 'c1' }], {})).toBe('c1');
  });

  it('finds a number by its text only when no item holds exactly this text', () => {
    const number = { label: 'Number', value: 1 };
    expect(new ValueText().of('1', [number], {})).toBe('Number');
    expect(new ValueText().of('1', [number, { label: 'Text', value: '1' }], {})).toBe('Text');
    expect(new ValueText().of(1, [{ label: 'Text', value: '1' }], {})).toBe('1');
  });

  it('keeps the label while the items do not have the value, and only for this value', () => {
    const valueText = new ValueText();
    valueText.of('c1', people, {});

    expect(valueText.of('c1', [], {})).toBe('Ada');
    expect(valueText.of('c1', [{ label: 'Ada Lovelace', value: 'c1' }], {})).toBe('Ada Lovelace');
    expect(valueText.of('c2', [], {})).toBe('c2');
    expect(valueText.of('c1', [], {})).toBe('c1');
  });

  it('forgets the label when the value goes away', () => {
    const valueText = new ValueText();
    valueText.of('c1', people, {});
    valueText.of(undefined, people, {});

    expect(valueText.of('c1', [], {})).toBe('c1');
    valueText.of(undefined, people, {});
    expect(valueText.of('c1', people, {})).toBe('Ada');
  });

  it('uses the kept item of a pick when the items change with the value', () => {
    const valueText = new ValueText();
    valueText.keep({ template: { label: 'Cid' }, value: 'c3' });
    valueText.keep(undefined);

    expect(valueText.of('c3', people, {})).toBe('Cid');
  });

  it('uses the picked item of two items with the same value', () => {
    const items = [
      { label: 'USA', value: 'us' },
      { label: 'United States', value: 'us' },
    ];
    const valueText = new ValueText();
    valueText.keep({ template: items[1], value: 'us' });

    expect(valueText.of('us', items, {})).toBe('United States');
    expect(valueText.of('us', [items[0]], {})).toBe('USA');
  });

  it('finds the item of an object that is a copy, also with other lists and objects in it', () => {
    const items = [
      { label: 'Oslo', value: { id: 1, area: [59, 10] } },
      { label: 'Rome', value: { id: 2, area: [41, 12] } },
    ];

    expect(new ValueText().of({ area: [41, 12], id: 2 }, items, {})).toBe('Rome');
    expect(new ValueText().of([41, 12], [{ label: 'Pair', value: [41, 12] }], {})).toBe('Pair');
    expect(new ValueText().of({ id: 1 }, items, { labelField: 'label' })).toBe('[object Object]');
    expect(new ValueText().of({}, [{ label: 'List', value: [] }], {})).toBe('[object Object]');
    expect(new ValueText().of({ a: 1 }, [{ label: 'B', value: { b: undefined } }], {})).toBe(
      '[object Object]',
    );
    const day = new Date(2026, 0, 2);
    expect(new ValueText().of(day, [{ label: 'New year', value: new Date(2026, 0, 1) }], {})).toBe(
      String(day),
    );
  });

  it('reads the items again only when the value, the items or the value key changes', () => {
    let reads = 0;
    const countReads = (label: string, value: string) => ({
      label,
      code: label,
      get value() {
        reads += 1;
        return value;
      },
    });
    const items = Array.from({ length: 5_000 }, (_, index) => countReads(`P${index}`, `p${index}`));
    const readsOf = (run: () => void) => {
      reads = 0;
      run();
      return reads;
    };
    const valueText = new ValueText();

    expect(readsOf(() => valueText.of('p4999', items, {}))).toBeGreaterThanOrEqual(5_000);
    expect(readsOf(() => expect(valueText.of('p4999', items, {})).toBe('P4999'))).toBe(0);
    expect(readsOf(() => valueText.of('p9', items, {}))).toBeLessThan(100);
    expect(readsOf(() => valueText.of('p9', [...items], {}))).toBeLessThan(100);
    expect(valueText.of('P7', items, { valueField: 'code' })).toBe('P7');
  });

  it('ignores the items that it cannot read', () => {
    expect(new ValueText().of('c1', [null, undefined, {}, ...people], {})).toBe('Ada');
    expect(new ValueText().of('c1', { results: people } as never, {})).toBe('c1');
  });
});
