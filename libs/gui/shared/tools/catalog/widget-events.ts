import type { AppWidgetKind } from '@golemui/apps';

/** The events that the widgets of a widget set send, by kind and by widget type. */
export type EventTables = {
  /** The events that every widget of a kind sends. */
  readonly byKind: Readonly<Record<AppWidgetKind, readonly string[]>>;
  /** The events that only some widget types send, with these types. */
  readonly onlyForSomeTypes: Readonly<Record<string, readonly string[]>>;
};

// The schema files accept the same five event names for every widget type that has `on`, but a
// widget sends only some of them. These tables list the events that the widgets really send.
const eventsThatAKindSends = {
  input: ['load', 'change', 'blur'],
  action: ['load', 'click'],
  layout: ['change'],
  display: ['click'],
};
const eventsThatOnlySomeTypesSend = { filter: ['dropdown', 'multiDropdown'] };

/** The events that the gui widgets send. */
export const guiEventTables: EventTables = {
  byKind: eventsThatAKindSends,
  onlyForSomeTypes: eventsThatOnlySomeTypesSend,
};

/**
 * Stops when the tables name a widget type that does not exist, so that a renamed type cannot
 * lose its events without a message.
 *
 * @param widgetTypes - Every widget type of the catalog.
 * @param tables - The events that the widgets send.
 */
export function checkTypesThatSendAnEvent(
  widgetTypes: readonly string[],
  tables: EventTables,
): void {
  for (const [eventName, types] of Object.entries(tables.onlyForSomeTypes)) {
    for (const widgetType of types) {
      if (!widgetTypes.includes(widgetType)) {
        throw new Error(
          `The table of the events that only some types send names "${widgetType}" for ` +
            `"${eventName}", but "${widgetType}" is no widget type.`,
        );
      }
    }
  }
}

/**
 * Gives the events of a widget type: the names that its schema accepts in `on` and that the
 * widget sends, in the order of the schema.
 *
 * @param widgetType - The widget type.
 * @param kind - The kind of the widget type.
 * @param acceptedNames - The event names that the schema of the type accepts in `on`.
 * @param tables - The events that the widgets send.
 * @returns The event names of the catalog entry.
 * @example
 * const names = ['load', 'click', 'change', 'filter', 'blur'];
 * eventsOfWidgetType('dropdown', 'input', names, guiEventTables);
 * // ['load', 'change', 'filter', 'blur']
 */
export function eventsOfWidgetType(
  widgetType: string,
  kind: AppWidgetKind,
  acceptedNames: readonly string[],
  tables: EventTables,
): string[] {
  return acceptedNames.filter((eventName) => {
    const sentByTheKind = tables.byKind[kind].includes(eventName);
    const typesThatSendTheEvent = Object.hasOwn(tables.onlyForSomeTypes, eventName)
      ? tables.onlyForSomeTypes[eventName]
      : [];
    const sentByTheType = typesThatSendTheEvent.includes(widgetType);
    return sentByTheKind || sentByTheType;
  });
}
