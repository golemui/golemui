import type { AppPropShape } from '@golemui/apps';
import { describeLocation, type SchemaLocation } from './schema-documents';

/** The names of some props of each widget type. */
type PropsByWidgetType = Readonly<Record<string, readonly string[]>>;

/** The props of a widget set that hold an address, by widget type. */
export type AddressTables = {
  /** The props that hold the address of an image that the widget loads, with `image-url`. */
  readonly images: PropsByWidgetType;
  /** The props that hold the address that a link opens, with the format `link-url`. */
  readonly links: PropsByWidgetType;
  /**
   * The other props whose name has a word of an address, such as the address of an upload. They get
   * no mark, because an app changes only the address of a link.
   */
  readonly others: PropsByWidgetType;
};

// A schema file does not mark an address, because a strict JSON Schema validator stops at a
// `format` that it does not know. So these tables name the props.

/** The props of the gui widgets that hold an address. */
export const guiAddressTables: AddressTables = {
  images: { image: ['src'] },
  links: { link: ['href'] },
  others: {},
};

/** The words of a message for each table. */
const tableNames: Readonly<Record<keyof AddressTables, string>> = {
  images: 'The table of the image addresses',
  links: 'The table of the link addresses',
  others: 'The table of the other addresses',
};

/** The mark that the shape of an address gets. */
export type AddressFormat = NonNullable<AppPropShape['format']>;

const formats: Readonly<Record<keyof AddressTables, AddressFormat | undefined>> = {
  images: 'image-url',
  links: 'link-url',
  others: undefined,
};

const tableKeys = ['images', 'links', 'others'] as const;

/**
 * Finds the table that names a prop.
 *
 * @param tables - The props that hold an address.
 * @param widgetType - The widget type of the prop.
 * @param propName - The name of the prop.
 * @returns The format for the prop. It has no `format` for a prop of the table `others`, and it is
 * undefined when no table names the prop.
 */
export function addressMarkOf(
  tables: AddressTables,
  widgetType: string,
  propName: string,
): { readonly format: AddressFormat | undefined } | undefined {
  const tableKey = tableKeys.find(
    (key) => Object.hasOwn(tables[key], widgetType) && tables[key][widgetType].includes(propName),
  );
  return tableKey && { format: formats[tableKey] };
}

/**
 * Stops when a table names a widget type that does not exist, so that a renamed type cannot lose
 * its mark without a message.
 *
 * @param widgetTypes - Every widget type of the catalog.
 * @param tables - The props that hold an address.
 */
export function checkTypesWithAnAddress(
  widgetTypes: readonly string[],
  tables: AddressTables,
): void {
  for (const tableKey of tableKeys) {
    for (const widgetType of Object.keys(tables[tableKey])) {
      if (!widgetTypes.includes(widgetType)) {
        throw new Error(`${tableNames[tableKey]} names "${widgetType}", which is no widget type.`);
      }
    }
  }
}

/**
 * Stops when a table names a prop that the widget type does not have, so that a renamed prop
 * cannot lose its mark without a message.
 *
 * @param widgetType - The widget type.
 * @param propNames - The props of the widget type.
 * @param tables - The props that hold an address.
 * @param location - The place of the props in the schema file, for the message.
 */
export function checkPropsWithAnAddress(
  widgetType: string,
  propNames: readonly string[],
  tables: AddressTables,
  location: SchemaLocation,
): void {
  for (const tableKey of tableKeys) {
    const table = tables[tableKey];
    const namesOfTheTable = Object.hasOwn(table, widgetType) ? table[widgetType] : [];
    for (const propName of namesOfTheTable) {
      if (!propNames.includes(propName)) {
        throw new Error(
          `${describeLocation(location)}: ${tableNames[tableKey]} names "${propName}" for ` +
            `"${widgetType}", but the widget type has no such prop.`,
        );
      }
    }
  }
}
