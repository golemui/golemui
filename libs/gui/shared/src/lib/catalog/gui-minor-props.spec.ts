import type { AppCatalog } from '@golemui/apps';
import { describe, expect, it } from 'vitest';
import { guiCatalog } from './gui-catalog.generated';
import { guiMinorProps } from './gui-minor-props';

const catalog: AppCatalog = guiCatalog;

/**
 * The names of most props that only replace a default text or icon: a name for a screen reader, a
 * message, an icon, and the texts of the buttons that edit a range.
 */
const MINOR_NAME = /AriaLabel$|Message$|Icon$|^(?:edit|confirmEdit|cancelEdit)[A-Z]/;

/** Props with such a name that have no default. A widget shows nothing in their place. */
const NO_DEFAULT = [
  'repeater.addButtonIcon',
  'repeater.removeButtonIcon',
  'table.emptyMessage',
] as const;

/** Props with another name that also only replace a default text. */
const OTHER_NAME = [
  'markdown.boldTitle',
  'markdown.headingTitle',
  'markdown.italicTitle',
  'markdown.linkTitle',
  'markdown.orderedListTitle',
  'markdown.quoteTitle',
  'markdown.splitViewTitle',
  'markdown.strikethroughTitle',
  'markdown.unorderedListTitle',
  'password.hidePasswordLabel',
  'password.showPasswordLabel',
  // Only a screen reader reads these two names.
  'rangeSlider.endLabel',
  'rangeSlider.startLabel',
] as const;

/**
 * Text props that are not minor, each with the reason. A new text prop of the catalog fails the
 * last test until a person puts it into one of the lists.
 */
const TEXTS_OF_THE_APP: { [prop: string]: string } = {
  addButtonIcon: 'has no default',
  addLabel: 'names what the user adds, such as "Add line"',
  alt: 'describes the picture',
  ariaLabel: 'names a button or a link that shows no label',
  autocomplete: 'is a word of HTML and no visible text',
  body: 'is the uid of a child',
  buttonLabel: 'names what the user uploads',
  caption: 'says what the content shows',
  currency: 'is the code of a currency',
  current: 'is the value of an item',
  defaultOpen: 'is the uid of a tab',
  emptyMessage: 'has no default',
  endTimeLabel: 'names a visible field',
  footer: 'is the uid of a child',
  hint: 'explains the input',
  href: 'is an address',
  icon: 'has no default',
  itemRenderer: 'is a name of the host',
  label: 'names the widget',
  labelField: 'is a key of an item',
  maxDate: 'is a date',
  maxDateTime: 'is a date with a time',
  maxTime: 'is a time',
  md: 'is the content',
  media: 'is the uid of a child',
  minDate: 'is a date',
  minDateTime: 'is a date with a time',
  minTime: 'is a time',
  placeholder: 'shows an example of the value, or asks for a choice',
  removeButtonIcon: 'has no default',
  removeLabel: 'names what the user removes, such as "Remove line"',
  separator: 'is a visible text between two values',
  sideLabel: 'names the part at the side, such as "Shop"',
  src: 'is an address',
  startTimeLabel: 'names a visible field',
  subtitle: 'is the content',
  text: 'is the content',
  timeLabel: 'names a visible field',
  title: 'is the content',
  toggleLabel: 'names the button that opens the part at the side',
  tooltip: 'has no default',
  valueField: 'is a key of an item',
  x: 'is a key of a row',
};

function propsOf(widgetType: string): string[] {
  return Object.keys(catalog[widgetType]?.props ?? {});
}

/** Whether a shape accepts any text, so that the prop can hold words or a name. */
function acceptsAnyText(widgetType: string, prop: string): boolean {
  const shape = catalog[widgetType]?.props?.[prop];
  const shapes = shape?.anyOf ?? (shape === undefined ? [] : [shape]);
  return shapes.some(({ type, enum: allowed }) => type === 'string' && allowed === undefined);
}

describe('guiMinorProps', () => {
  it('has each prop that only replaces a default text or icon', () => {
    const noDefault = new Set<string>(NO_DEFAULT);
    const otherName = new Set<string>(OTHER_NAME);
    const expected = Object.keys(catalog).flatMap((widgetType) => {
      const names = propsOf(widgetType).filter((prop) => {
        const place = `${widgetType}.${prop}`;
        return otherName.has(place) || (MINOR_NAME.test(prop) && !noDefault.has(place));
      });
      return names.length === 0 ? [] : [[widgetType, names]];
    });

    const actual = Object.entries(guiMinorProps).map(([widgetType, names]) => [
      widgetType,
      propsOf(widgetType).filter((prop) => (names as readonly string[]).includes(prop)),
    ]);

    expect(Object.fromEntries(actual)).toEqual(Object.fromEntries(expected));
  });

  it('names each prop one time, and only props that the widget type has', () => {
    for (const [widgetType, names] of Object.entries(guiMinorProps)) {
      expect(new Set(names).size, widgetType).toBe(names.length);
      expect(propsOf(widgetType), widgetType).toEqual(expect.arrayContaining([...names]));
    }
  });

  it('has no prop that a widget must have', () => {
    const required = Object.entries(guiMinorProps).flatMap(([widgetType, names]) =>
      (catalog[widgetType]?.required ?? []).filter((prop) =>
        (names as readonly string[]).includes(prop),
      ),
    );

    expect(required).toEqual([]);
  });

  it('names only exceptions that the catalog has', () => {
    for (const place of [...NO_DEFAULT, ...OTHER_NAME]) {
      const [widgetType = '', prop = ''] = place.split('.');
      expect(propsOf(widgetType), place).toContain(prop);
    }
    // An exception with no reason would hide a mistake in the pattern.
    expect(NO_DEFAULT.filter((place) => !MINOR_NAME.test(place.split('.')[1] ?? ''))).toEqual([]);
    expect(OTHER_NAME.filter((place) => MINOR_NAME.test(place.split('.')[1] ?? ''))).toEqual([]);
  });

  it('leaves out only text props with a known reason', () => {
    const minorOf: { readonly [widgetType: string]: readonly string[] } = guiMinorProps;
    const leftOut = Object.keys(catalog).flatMap((widgetType) =>
      propsOf(widgetType).filter(
        (prop) => acceptsAnyText(widgetType, prop) && !(minorOf[widgetType] ?? []).includes(prop),
      ),
    );

    expect([...new Set(leftOut)].sort()).toEqual(Object.keys(TEXTS_OF_THE_APP).sort());
  });
});
