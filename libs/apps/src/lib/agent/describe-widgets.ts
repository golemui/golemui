import type { AppCatalogEntry, AppPropShape } from '../catalog/app-catalog.js';
import { shapeNameOf } from '../validate/check-shape.js';
import { describeData, quotedText } from './data-text.js';
import { widgetTypesOf } from './example-operations.js';
import type { DescribeAppFormatOptions, FormatOptions } from './format-options.js';
import { checkedFormatOptions } from './format-options.js';
import type { AppWidgetText } from './format-texts.js';
import {
  limitsText,
  listText,
  nameText,
  numberLimitsText,
  objectText,
  unionText,
} from './type-text.js';

/** The first line of the complete lines. They come after the format text, which has short lines. */
const COMPLETE_LINES = 'These are the complete lines of these types. They replace the short lines.';
/** A name of a type is a text of the model, so a message has only its start. */
const LONGEST_TYPE_NAME = 40;
/** A line names another type only when it saves this number of characters or more. */
const SMALLEST_SAVING = 100;
/** No handler of an app can handle this event, so the lines for an app do not have it. */
const LOAD_EVENT = 'load';
const TRANSLATION_KEYS = 'default,key,params';

/** Options of the two other functions, so that their objects are right here too. */
const OTHER_OPTIONS = ['requests', 'agentWritable', 'scopeRoots'];

/** What the lines of one text have in common. */
type LineRules = {
  /** `true` for a line with each prop, also one that only replaces a default text or icon. */
  readonly hasEveryProp: boolean;
  /** Events that the line of an input leaves out, because a sentence before the lines has them. */
  readonly eventsOfInputs: readonly string[];
  /** `true` when a line says what the detail of an event holds. */
  readonly hasDetails: boolean;
  /** `true` for lines with the event `load`. */
  readonly hasLoad: boolean;
};

/** The props that the line of one type has. */
type ListedProps = {
  /** The text of each prop, such as `rows: number`, by the name of the prop. */
  readonly texts: ReadonlyMap<string, string>;
  /** The text of each prop that the line only counts. */
  readonly leftOut: ReadonlyMap<string, string>;
};

/** A type whose props another type has too. */
type BaseType = { readonly type: string; readonly props: ListedProps };

/** Says if a shape is the one of a text for the user: a text, or a translation with its key. */
function isTextOrTranslation({ anyOf }: AppPropShape): boolean {
  if (anyOf?.length !== 2) {
    return false;
  }
  const [text, translation] = anyOf;
  const keys = Object.keys(translation.properties ?? {}).sort();
  return text.type === 'string' && keys.join() === TRANSLATION_KEYS;
}

function textOfProperty(name: string, shape: AppPropShape, required: readonly string[]): string {
  return `${nameText(name)}${required.includes(name) ? '' : '?'}: ${textOfShape(shape)}`;
}

function textOfObject({ properties = {}, required = [], ...shape }: AppPropShape): string {
  const keys = Object.entries(properties).map(([name, value]) => {
    return textOfProperty(name, value, required);
  });
  const { additionalProperties: otherKeys } = shape;
  if (typeof otherKeys === 'object') {
    return objectText(keys, textOfShape(otherKeys));
  }
  return objectText(keys, otherKeys === true && keys.length > 0 ? 'any' : undefined);
}

function textOfType(typeName: string, shape: AppPropShape): string {
  switch (typeName) {
    case 'array': {
      const items = listText(shape.items === undefined ? 'any' : textOfShape(shape.items));
      return `${items}${limitsText(shape.minItems, shape.maxItems, ' items')}`;
    }
    case 'object':
      return textOfObject(shape);
    case 'string':
      return `string${limitsText(shape.minLength, shape.maxLength, ' characters')}`;
    case 'number':
    case 'integer':
      return `${typeName}${numberLimitsText(shape)}`;
    default:
      return typeName;
  }
}

/** Writes a shape of the catalog in a notation that looks like a type of TypeScript. */
function textOfShape(shape: AppPropShape): string {
  if (isTextOrTranslation(shape)) {
    return 'Text';
  }
  if (shape.$ref !== undefined) {
    return nameText(shapeNameOf(shape.$ref));
  }
  if (shape.const !== undefined) {
    return describeData(shape.const);
  }
  if (shape.enum !== undefined) {
    return unionText(shape.enum.map(describeData));
  }
  if (shape.anyOf !== undefined) {
    return unionText(shape.anyOf.map(textOfShape));
  }
  const typeNames = typeof shape.type === 'string' ? [shape.type] : (shape.type ?? ['any']);
  return unionText(typeNames.map((typeName) => textOfType(typeName, shape)));
}

function listedPropsOf(
  { props = {}, required = [] }: AppCatalogEntry,
  { minorProps = [] }: AppWidgetText,
  { hasEveryProp }: LineRules,
): ListedProps {
  const texts = Object.entries(props).map(([name, shape]): [string, string] => {
    return [name, textOfProperty(name, shape, required)];
  });
  const isListed = ([name]: [string, string]) => {
    return hasEveryProp || required.includes(name) || !minorProps.includes(name);
  };
  return {
    texts: new Map(texts.filter(isListed)),
    leftOut: new Map(texts.filter((entry) => !isListed(entry))),
  };
}

function lengthOf({ texts }: ListedProps): number {
  return [...texts.values()].join(', ').length;
}

/** Says if a type has every prop of another one, also the ones that the other line only counts. */
function hasPropsOf({ texts, leftOut }: ListedProps, other: ListedProps): boolean {
  return (
    [...other.texts].every(([name, text]) => texts.get(name) === text) &&
    [...other.leftOut].every(([name, text]) => (leftOut.get(name) ?? texts.get(name)) === text)
  );
}

/**
 * Finds for each type another one whose props it has too, so that its line can name that type in
 * place of these props. The line of the other type has all of its props, so a reader needs two
 * lines and never three.
 */
function baseTypesOf(propsOfTypes: ReadonlyMap<string, ListedProps>): Map<string, BaseType> {
  const baseTypes = new Map<string, BaseType>();
  const types = [...propsOfTypes].map(([type, props]) => ({ type, props, size: lengthOf(props) }));
  // A type with fewer props comes first, so each type that can be a base has its answer before.
  // When two types list the same props, the one that counts fewer props comes first.
  const bySize = [...types].sort((first, second) => {
    return first.size - second.size || first.props.leftOut.size - second.props.leftOut.size;
  });
  bySize.forEach(({ type, props }, index) => {
    const base = bySize
      .slice(0, index)
      .filter((other) => other.size >= SMALLEST_SAVING && !baseTypes.has(other.type))
      .filter((other) => hasPropsOf(props, other.props))
      .at(-1);
    if (base !== undefined) {
      baseTypes.set(type, base);
    }
  });
  return baseTypes;
}

function textOfProps({ texts, leftOut }: ListedProps, base?: BaseType): string {
  const ownTexts = [...texts]
    .filter(([name]) => base === undefined || !base.props.texts.has(name))
    .map(([, text]) => text);
  // The line of the other type counts its own props already.
  const ownLeftOut = [...leftOut.keys()].filter((name) => !base?.props.leftOut.has(name));
  if (ownLeftOut.length > 0) {
    ownTexts.push(`+${ownLeftOut.length}`);
  }
  const ownProps = `{${ownTexts.join(', ')}}`;
  if (base === undefined) {
    return `Props ${ownProps}.`;
  }
  const start = `Props of ${nameText(base.type)}`;
  return ownTexts.length === 0 ? `${start}.` : `${start} and ${ownProps}.`;
}

function textOfKind({ kind, defaultValue, dateTime, sensitive }: AppCatalogEntry): string {
  const value = defaultValue === undefined ? '' : `: ${textOfShape(defaultValue)}`;
  const marks = [dateTime === undefined ? '' : ', local time', sensitive ? ', secret' : ''];
  return `${kind}${value}${marks.join('')}`;
}

function textsOfEvents(
  { kind, events }: AppCatalogEntry,
  { events: details = {} }: AppWidgetText,
  { eventsOfInputs, hasDetails, hasLoad }: LineRules,
): string[] {
  const names = events.filter((event) => hasLoad || event !== LOAD_EVENT);
  const knownEvents = kind === 'input' ? eventsOfInputs : [];
  const listed = names.filter((event) => !knownEvents.includes(event)).map(nameText);
  return [
    ...(listed.length === 0 ? [] : [`Events: ${listed.join(', ')}.`]),
    ...names
      .filter((event) => hasDetails && Object.hasOwn(details, event))
      .map((event) => `Detail of ${nameText(event)}: ${details[event]}`),
  ];
}

function textsOfChildren({ minChildren, maxChildren }: AppCatalogEntry): string[] {
  const limits = limitsText(minChildren, maxChildren);
  return limits === '' ? [] : [`Children${limits}.`];
}

/** Writes the line of one type. */
function lineOf(
  type: string,
  entry: AppCatalogEntry,
  text: AppWidgetText,
  propsText: string,
  rules: LineRules,
): string {
  const { dependentRequired = {}, $defs = {} } = entry;
  const parts = [
    ...(text.description === undefined ? [] : [text.description]),
    ...(entry.props === undefined ? [] : [propsText]),
    ...Object.entries($defs).map(([name, shape]) => `${nameText(name)} = ${textOfShape(shape)}.`),
    ...Object.entries(dependentRequired).map(([prop, needed]) => {
      return `${nameText(prop)} needs ${needed.map(nameText).join(', ')}.`;
    }),
    ...textsOfChildren(entry),
    ...textsOfEvents(entry, text, rules),
    ...(text.example === undefined ? [] : [`Example: ${describeData(text.example)}`]),
  ];
  const start = `- ${nameText(type)} (${textOfKind(entry)})`;
  return parts.length === 0 ? start : `${start}: ${parts.join(' ')}`;
}

/** Gives the text of a type. An example with a type that a document cannot use is left out. */
function textOfWidget({ texts, listedTypes }: FormatOptions, type: string): AppWidgetText {
  const { widgets = {} } = texts;
  if (!Object.hasOwn(widgets, type)) {
    return {};
  }
  const { example, ...text } = widgets[type];
  const types = example === undefined ? [] : widgetTypesOf({ body: [example] });
  const isUsable = types.length > 0 && types.every((name) => listedTypes.includes(name));
  return isUsable ? { ...text, example } : text;
}

/** Writes names as in a sentence, such as `load, change and blur`. */
function listOfNames(names: readonly string[]): string {
  const texts = names.map(nameText);
  const last = texts.pop();
  return texts.length === 0 ? `${last}` : `${texts.join(', ')} and ${last}`;
}

/** Gives the events that every listed input sends. */
function eventsOfInputsIn({ catalog, listedTypes }: FormatOptions, hasLoad: boolean): string[] {
  const inputs = listedTypes.map((type) => catalog[type]).filter(({ kind }) => kind === 'input');
  const events = inputs.length < 2 ? [] : inputs[0].events;
  return events.filter((event) => {
    const isListed = hasLoad || event !== LOAD_EVENT;
    return isListed && inputs.every((input) => input.events.includes(event));
  });
}

/**
 * Writes the part of the format text about the widgets: one line for each type that a document can
 * use, in the order of the catalog.
 *
 * @param options - The checked options of the call.
 * @param isApp - `false` for one page body. No expression of it reads the detail of an event, so
 * its lines do not have the texts of the details. The host can handle its event `load`, so its
 * lines have this event.
 * @returns The lines. The first one can say which events every input sends.
 */
export function linesOfWidgets(options: FormatOptions, isApp: boolean): string[] {
  const { catalog, listedTypes, hasEveryProp } = options;
  const hasLoad = !isApp;
  const eventsOfInputs = eventsOfInputsIn(options, hasLoad);
  const rules: LineRules = { hasEveryProp, eventsOfInputs, hasDetails: isApp, hasLoad };
  const propsOfTypes = new Map(
    listedTypes.map((type) => {
      return [type, listedPropsOf(catalog[type], textOfWidget(options, type), rules)];
    }),
  );
  const baseTypes = baseTypesOf(propsOfTypes);
  const lines = [...propsOfTypes].map(([type, props]) => {
    const propsText = textOfProps(props, baseTypes.get(type));
    return lineOf(type, catalog[type], textOfWidget(options, type), propsText, rules);
  });
  return eventsOfInputs.length === 0
    ? lines
    : [`Every input sends ${listOfNames(eventsOfInputs)}.`, ...lines];
}

/**
 * Writes the complete lines of some widget types for a language model. The text of
 * {@link describeAppFormat} counts the props that only replace a default text or icon. This text
 * has each prop, so give it to a model that asks for one of them. It also has each event and its
 * detail, so it has facts that only an app or only a page body can use.
 *
 * A model can choose the names. So the message for an unknown name has at most 40 characters of it,
 * as a JSON text.
 *
 * @param widgetTypes - The names of the types.
 * @param options - The catalog, the types that a document can use, and the texts of the widgets.
 * The options of `describeAppFormat` are right too. The function checks their other keys, and the
 * text does not depend on them.
 * @returns A first line and one line for each type, in the order of the catalog. The words can
 * change in each release. The text is empty for an empty list.
 * @throws A `TypeError` for names that are no list, for a type that a document cannot use, and for
 * a wrong option.
 * @example
 * describeWidgets(['datePicker'], { catalog });
 * // These are the complete lines of these types. They replace the short lines.
 * // - datePicker (input: string): Props {placeholder?: Text, nextMonthIcon?: string}. ...
 */
export function describeWidgets(
  widgetTypes: readonly string[],
  options: Pick<DescribeAppFormatOptions, 'catalog' | 'allowedWidgets' | 'texts'>,
): string {
  if (!Array.isArray(widgetTypes)) {
    throw new TypeError('describeWidgets takes a list of the names of widget types.');
  }
  const checked = checkedFormatOptions(options, 'describeWidgets', OTHER_OPTIONS);
  const { catalog, listedTypes } = checked;
  const unknownType = widgetTypes.find((type) => !listedTypes.includes(type));
  if (unknownType !== undefined) {
    throw new TypeError(
      `Unknown widget type ${quotedText(String(unknownType), LONGEST_TYPE_NAME)}. Use a type of ` +
        'the list of the widgets.',
    );
  }
  const rules: LineRules = {
    hasEveryProp: true,
    eventsOfInputs: [],
    hasDetails: true,
    hasLoad: true,
  };
  const lines = listedTypes
    .filter((type) => widgetTypes.includes(type))
    .map((type) => {
      const text = textOfWidget(checked, type);
      const propsText = textOfProps(listedPropsOf(catalog[type], text, rules));
      return lineOf(type, catalog[type], text, propsText, rules);
    });
  return lines.length === 0 ? '' : [COMPLETE_LINES, ...lines].join('\n');
}
