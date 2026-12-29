import type { AppCatalog } from '../catalog/app-catalog.js';
import { isPlainObject } from '../decode/describe-value.js';
import { isId } from '../validate/check-ids.js';
import type { DeclaredRequests } from '../validate/checked-options.js';
import {
  checkedOptionsOf,
  checkedRequests,
  checkedScopeRoots,
  saysWhatChangesData,
} from '../validate/checked-options.js';
import type { ValidateAppDocumentOptions } from '../validate/validate-app-document.js';
import { hasOnlyVisibleCharacters, quotedText } from './data-text.js';
import type { AppFormatTexts } from './format-texts.js';

const LONGEST_WIDGET_TEXT = 300;
const LONGEST_VALIDATOR_TEXT = 600;
/** The most characters of a name in a message of this file. */
const LONGEST_NAME_IN_MESSAGE = 100;
/** The options of each function beside the ones that the validators share. */
const TEXT_OPTIONS = ['texts', 'props'];

/**
 * What a host declares for its documents. The same objects go to `validateAppDocument`, to
 * `applyOperations` and to the runtime.
 */
export type AppHostDeclarations = Pick<
  ValidateAppDocumentOptions,
  'requests' | 'functions' | 'hostEvents' | 'validators' | 'imageOrigins'
>;

type SharedFormatOptions = {
  /** What each widget type accepts. It is the catalog of `validateAppDocument`. */
  catalog: AppCatalog;
  /**
   * The widget types that a document can use. With no list, the text has every type of the catalog.
   * The order of the list changes nothing.
   */
  allowedWidgets?: readonly string[];
  /**
   * What the catalog does not say about the widgets and the validators. It becomes a part of the
   * text for the model, so take it only from a package that you accept as code. Each text of a
   * widget is one line with at most 300 characters, and each text of a validator is one line with
   * at most 600.
   */
  texts?: AppFormatTexts;
  /**
   * `short` is the default: a line of a widget only counts the props that replace a default text or
   * icon. `describeWidgets` gives the complete lines of single types. `all` writes every prop.
   */
  props?: 'short' | 'all';
};

/**
 * The options of {@link describeAppFormat}. The declarations of the host have the same meaning as
 * for `validateAppDocument`. With no key, such as no `requests`, the text has no list of these
 * things. With an empty object, it says that the host has none.
 */
export type DescribeAppFormatOptions = SharedFormatOptions &
  AppHostDeclarations & {
    /**
     * The keys of `app` that an agent can change in the running app. It is the option of
     * `createAppRuntime` with this name. With one key or more, the text explains the operation
     * `setApp`.
     */
    agentWritable?: readonly string[];
  };

/** The options of {@link describePageFormat}. */
export type DescribePageFormatOptions = SharedFormatOptions &
  Omit<AppHostDeclarations, 'requests'> & {
    /** The names that the host adds to the form, each with no `$`, as for `validatePageBody`. */
    scopeRoots?: readonly string[];
  };

/** The options of one call after their check. */
export type FormatOptions = {
  readonly catalog: AppCatalog;
  /** The types that a document can use, in the order of the catalog. */
  readonly listedTypes: readonly string[];
  readonly texts: AppFormatTexts;
  /** `true` when the lines of the widgets have every prop. */
  readonly hasEveryProp: boolean;
  /** What the host wrote about itself, after the check. */
  readonly declarations: AppHostDeclarations;
  /** What the validator reads of each request. `undefined` when the host gave no list. */
  readonly requests: DeclaredRequests | undefined;
  /** `true` when the list of the requests says for each one if it changes data. */
  readonly marksEachRequest: boolean;
  readonly writableKeys: readonly string[];
  readonly scopeRoots: readonly string[];
};

function checkText(text: unknown, words: string, limit: number): void {
  if (text === undefined) {
    return;
  }
  if (typeof text !== 'string' || text.length > limit || !hasOnlyVisibleCharacters(text)) {
    throw new TypeError(
      `${words} must be one line with at most ${limit} characters, and with no character that has ` +
        'no visible form.',
    );
  }
}

function checkObject(value: unknown, words: string): void {
  if (!isPlainObject(value)) {
    throw new TypeError(`${words} must be an object.`);
  }
}

/** Each of these texts is a part of a line for the model, so it cannot start a line of its own. */
function checkTexts(texts: AppFormatTexts): void {
  checkObject(texts, 'The option "texts"');
  const { widgets = {}, validators = {} } = texts;
  checkObject(widgets, 'The key "widgets" of "texts"');
  checkObject(validators, 'The key "validators" of "texts"');
  for (const [type, widgetText] of Object.entries(widgets)) {
    const widget = `the widget type ${quotedText(type, LONGEST_NAME_IN_MESSAGE)} in "texts"`;
    checkObject(widgetText, `The value of ${widget}`);
    const { description, events = {} } = widgetText;
    checkText(description, `The description of ${widget}`, LONGEST_WIDGET_TEXT);
    checkObject(events, `The key "events" of ${widget}`);
    for (const [event, text] of Object.entries(events)) {
      const name = quotedText(event, LONGEST_NAME_IN_MESSAGE);
      checkText(text, `The text of the event ${name} of ${widget}`, LONGEST_WIDGET_TEXT);
    }
  }
  for (const [type, text] of Object.entries(validators)) {
    const name = quotedText(type, LONGEST_NAME_IN_MESSAGE);
    const words = `The text of the validator type ${name} in "texts"`;
    checkText(text, words, LONGEST_VALIDATOR_TEXT);
  }
}

/** The names stand in a sentence of the text, so each one has the form of a key of `app`. */
function checkedWritableKeys(agentWritable: unknown, functionName: string): readonly string[] {
  const isKey = (key: unknown) => typeof key === 'string' && isId(key);
  if (!Array.isArray(agentWritable) || !agentWritable.every(isKey)) {
    throw new TypeError(
      `The option "agentWritable" of ${functionName} must be a list of keys of "app".`,
    );
  }
  return agentWritable;
}

/**
 * Checks the options that the functions of the format text share. The declarations of the host have
 * the same rules as in the validator. Only the most characters of a description and of a name are a
 * rule of the text, and `describe-host.ts` checks them.
 *
 * @param options - The options of the call.
 * @param functionName - The name of the function, for a message.
 * @param otherKeys - The options that only this function takes.
 * @returns The checked options.
 * @throws A `TypeError` for an unknown key and for a wrong value.
 */
export function checkedFormatOptions(
  options: DescribeAppFormatOptions & DescribePageFormatOptions,
  functionName: string,
  otherKeys: readonly string[],
): FormatOptions {
  const allowedKeys = [...TEXT_OPTIONS, ...otherKeys];
  const { checkedCatalog, allowedWidgets } = checkedOptionsOf(options, allowedKeys, functionName);
  const { texts = {}, props = 'short', agentWritable = [], requests = {} } = options;
  if (props !== 'short' && props !== 'all') {
    throw new TypeError(`The option "props" of ${functionName} must be "short" or "all".`);
  }
  checkTexts(texts);
  const { catalog, types } = checkedCatalog;
  return {
    catalog,
    listedTypes: types.filter((type) => allowedWidgets?.includes(type) ?? true),
    texts,
    hasEveryProp: props === 'all',
    declarations: options,
    requests: checkedRequests(options.requests, functionName),
    marksEachRequest: saysWhatChangesData(requests),
    writableKeys: checkedWritableKeys(agentWritable, functionName),
    scopeRoots: checkedScopeRoots(options.scopeRoots, functionName) ?? [],
  };
}
