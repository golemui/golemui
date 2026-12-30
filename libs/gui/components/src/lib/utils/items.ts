import { isListItem } from '../components/list-items.js';
import type { GuiPillItem } from '../components/pills.js';
import type { ListItem, OptionValue } from '../types.js';

/** How to read the items given as objects: which keys hold the text and the value. */
export type ItemFields = {
  /** The key of the text to show. `label` by default. */
  labelField?: string;
  /** The key of the value. */
  valueField?: string;
  /**
   * The keys the search looks in. By default `labelField` and `valueField`, or every key when
   * neither is set.
   */
  searchFields?: string[];
};

/**
 * The items whose text contains `query`, ignoring case. A value is searched as it is, an object in
 * its `searchFields`. Keys that hold nothing never match.
 */
export function searchItems<T>(items: readonly T[], query: string, fields: ItemFields = {}): T[] {
  const needle = query.toLowerCase();
  const matches = (value: unknown) => value != null && String(value).toLowerCase().includes(needle);
  const searchFields =
    fields.searchFields ??
    [fields.labelField, fields.valueField].filter((field): field is string => !!field);

  return items.filter((item) => {
    if (item === null || typeof item !== 'object') return matches(item);

    const keys = Object.keys(item);
    return (searchFields.length ? keys.filter((key) => searchFields.includes(key)) : keys).some(
      (key) => matches((item as Record<string, unknown>)[key]),
    );
  });
}

/** The text of an item: a value as it is, an object's `labelField` (`label` by default). */
export function itemLabel(template: unknown, labelField?: string): string {
  return template !== null && typeof template === 'object'
    ? String((template as Record<string, unknown>)[labelField ?? 'label'])
    : String(template);
}

/**
 * Gives the text that the field of a dropdown shows for its value: the label of the item that holds
 * the value, or the value itself when no item holds it.
 *
 * It keeps the last item that held the value. So the label stays when the items change and do not
 * have the value any more, for example the results of a search on the server.
 *
 * @example
 * ```ts
 * const valueText = new ValueText();
 * valueText.of('c1', [{ label: 'Ada', value: 'c1' }], {}); // 'Ada'
 * valueText.of('c1', [], {}); // 'Ada'
 * valueText.of('c2', [], {}); // 'c2'
 * ```
 */
export class ValueText {
  private item: ListItem<unknown> | undefined;
  // The input of the last search. A dropdown renders at each key press, and the list can be long.
  private searched: { value: unknown; items: unknown; valueField?: string } | undefined;

  /**
   * Keeps the item that the user picked. The items can be other ones before the next `of`.
   *
   * @param item - The picked item. `undefined` changes nothing.
   */
  keep(item: ListItem<unknown> | undefined): void {
    if (item !== undefined) {
      this.item = item;
      this.searched = undefined;
    }
  }

  /**
   * @param value - The value of the dropdown.
   * @param items - All the items of the dropdown, also while a search shows only some of them.
   * @param fields - The keys of the label and of the value in an item.
   * @returns The text for the field. It is empty for a dropdown with no value.
   */
  of(value: unknown, items: readonly unknown[] | undefined, fields: ItemFields): string {
    if (value === undefined) {
      this.item = undefined;
      this.searched = undefined;
      return '';
    }
    const { valueField } = fields;
    const isSearched =
      this.searched !== undefined &&
      this.searched.value === value &&
      this.searched.items === items &&
      this.searched.valueField === valueField;
    if (!isSearched) {
      // An expression can give `items` that are not a list. `gui-list` shows no item then.
      this.item = this.findItem(value, Array.isArray(items) ? items : [], valueField);
      this.searched = { value, items, valueField };
    }
    const label = this.item === undefined ? undefined : labelOf(this.item, fields.labelField);
    return String(label ?? value ?? '');
  }

  private findItem(
    value: unknown,
    items: readonly unknown[],
    valueField: string | undefined,
  ): ListItem<unknown> | undefined {
    const kept = this.item;
    if (kept === undefined || !isSameValue(kept.value, value)) {
      return itemOfValue(value, items, valueField);
    }
    // Two items can have the same value, and the user picked this one.
    const isKeptInItems =
      kept.value === value && items.some((item) => item === kept.template || item === kept);
    return isKeptInItems ? kept : (itemOfValue(value, items, valueField) ?? kept);
  }
}

/** An item with exactly this value comes before an item whose number is written the same. */
function itemOfValue(
  value: unknown,
  items: readonly unknown[],
  valueField: string | null | undefined,
): ListItem<unknown> | undefined {
  let sameText: ListItem<unknown> | undefined;
  for (const input of items) {
    // A JSON definition can have `null` here, and the list reads `value` then.
    const item = asListItem(input, valueField ?? 'value');
    if (item.value === value) {
      return item;
    }
    if (sameText === undefined && isSameValue(item.value, value)) {
      sameText = item;
    }
  }
  return sameText;
}

/** Reads one item with no exception, because `gui-list` reports the items that it cannot read. */
function asListItem(input: unknown, valueField: string): ListItem<unknown> {
  if (isListItem(input)) {
    return input;
  }
  const isObject = input !== null && typeof input === 'object';
  const value = isObject ? (input as Record<string, unknown>)[valueField] : input;
  return { template: input, value: value as OptionValue };
}

/**
 * The text `'1'` is the same value as the number `1`, as in the list. An object from saved data is a
 * copy of the object of the item, so its content counts.
 */
function isSameValue(itemValue: unknown, value: unknown): boolean {
  return (
    itemValue === value ||
    (typeof itemValue === 'number' && String(itemValue) === value) ||
    hasSameContent(itemValue, value)
  );
}

/** True for two objects of JSON data, or two lists, with the same content. */
function hasSameContent(first: unknown, second: unknown): boolean {
  if (!isJsonObject(first) || !isJsonObject(second)) {
    return false;
  }
  const keys = Object.keys(first);
  return (
    Array.isArray(first) === Array.isArray(second) &&
    keys.length === Object.keys(second).length &&
    keys.every(
      (key) =>
        key in second && (first[key] === second[key] || hasSameContent(first[key], second[key])),
    )
  );
}

/** False for a `Date` and a `Map`, because their keys do not say what they hold. */
function isJsonObject(value: unknown): value is Record<string, unknown> {
  return Array.isArray(value) || Object.prototype.toString.call(value) === '[object Object]';
}

function labelOf({ template }: ListItem<unknown>, labelField: string | null | undefined): unknown {
  return template !== null && typeof template === 'object'
    ? (template as Record<string, unknown>)[labelField ?? 'label']
    : template;
}

/**
 * The pills of the selected values, in order. Each value's text comes from the first of `items`
 * that holds it, then of `fallbackItems`, or is the value itself when none does.
 */
export function selectedPills(
  values: readonly OptionValue[],
  items: readonly ListItem<unknown>[],
  labelField?: string,
  fallbackItems: readonly ListItem<unknown>[] = [],
): GuiPillItem[] {
  return values.map((value) => {
    const item =
      items.find((candidate) => candidate.value === value) ??
      fallbackItems.find((candidate) => candidate.value === value);
    return {
      key: String(value),
      label: item ? itemLabel(item.template, labelField) : String(value),
    };
  });
}
