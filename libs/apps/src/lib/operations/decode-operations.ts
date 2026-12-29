import type { DecodeContext, Decoder, Place, Shape } from '../decode/decoders.js';
import {
  arrayOf,
  decodeJson,
  decodeString,
  mapOf,
  newDecodeContext,
  oneOf,
  optional,
  reference,
  rejectType,
  reportedIssues,
  reportIssue,
  reportMissingKey,
  reportWrongValue,
  required,
  strictObject,
} from '../decode/decoders.js';
import type { PlainObject } from '../decode/describe-value.js';
import { describeValue, isPlainObject, quoteText, valueOfKey } from '../decode/describe-value.js';
import { childPointer } from '../decode/json-pointer.js';
import type { AppPropValue } from '../format/app-widget.js';
import type { DialogReference, PageReference } from '../format/references.js';
import type { AppIssue } from '../issues/app-issue.js';
import type { AppOperation, AppWidgetOperation, AppWidgetToWrite } from './app-operation.js';
import type { AppOperationIssue } from './operation-issue.js';
import { partsOfPointer } from './parse-pointer.js';

type OperationName = AppOperation['op'];
type OperationOf<Name extends OperationName> = Extract<AppOperation, { op: Name }>;

/** The keys of the page and of the dialog, before the check that only one of them is there. */
type KeysOfSurface = { page?: PageReference; dialog?: DialogReference };
type UpsertWidgetKeys = KeysOfSurface & {
  op: 'upsertWidget';
  widget: AppWidgetToWrite;
  parent?: string;
  after?: string;
  before?: string;
};
type RemoveWidgetKeys = KeysOfSurface & { op: 'removeWidget'; uid: string };
type SetPropsKeys = KeysOfSurface & {
  op: 'setProps';
  uid: string;
  props: { [name: string]: AppPropValue | null };
};

/** The operations of a batch, or the faults of its form. */
export type DecodedBatch<Operation = AppOperation> =
  | { ok: true; operations: Operation[] }
  | { ok: false; issues: AppOperationIssue[] };

const OPERATION_EXPECTED = 'an operation object';
const OPERATION_WITH_NO_NAME = 'an operation';
const BATCH_PLACE: Place = { pointer: '', name: 'batch' };
const ONE_OPERATION_HINT = ' Write one operation as a list with one item.';

function operationDecoder<Name extends OperationName>(
  name: Name,
  shape: Shape<OperationOf<Name>>,
): Decoder<OperationOf<Name>> {
  return strictObject<OperationOf<Name>>({
    expected: OPERATION_EXPECTED,
    owner: `operation ${quoteText(name)}`,
    shape,
  });
}

/** The keys of a widget operation of which it can have only one. */
type EitherOrKeys = KeysOfSurface & { after?: string; before?: string };

/** Reports two keys that cannot stand together. It returns `false` for a fault. */
function hasNotBoth(
  operation: PlainObject,
  first: keyof EitherOrKeys,
  second: keyof EitherOrKeys,
  place: Place,
  context: DecodeContext,
): boolean {
  if (valueOfKey(operation, first) === undefined || valueOfKey(operation, second) === undefined) {
    return true;
  }
  const expected = `"${first}" or "${second}"`;
  reportWrongValue(context, 'INVALID_VALUE', place, expected, 'both keys', ' Keep one of them.');
  return false;
}

/** Makes the decoder of an operation on a widget, which has exactly one of `page` and `dialog`. */
function widgetOperationDecoder<Keys extends EitherOrKeys & Pick<AppWidgetOperation, 'op'>>(
  name: Keys['op'],
  shape: Shape<Keys>,
  otherNames?: { [written: string]: string },
): Decoder<Extract<AppWidgetOperation, { op: Keys['op'] }>> {
  const owner = `operation ${quoteText(name)}`;
  const decodeKeys = strictObject<Keys>({ expected: OPERATION_EXPECTED, owner, shape, otherNames });
  return (input, place, context) => {
    if (!isPlainObject(input)) {
      return rejectType(context, place, OPERATION_EXPECTED, input);
    }
    const operation = decodeKeys(input, place, context);
    // An operation with a fault has no copy. The checks then read the input, so that the author
    // gets each fault at once.
    const written = (operation ?? input) as PlainObject;
    const hasSurface = ['page', 'dialog'].some((key) => valueOfKey(written, key) !== undefined);
    if (!hasSurface) {
      const message = `Missing required key "page" or "dialog" on ${owner}.`;
      reportIssue(context, 'MISSING_KEY', place.pointer, message);
    }
    const hasOneSurface = hasNotBoth(written, 'page', 'dialog', place, context);
    const hasOneSibling = hasNotBoth(written, 'after', 'before', place, context);
    return hasSurface && hasOneSurface && hasOneSibling
      ? (operation as unknown as Extract<AppWidgetOperation, { op: Keys['op'] }>)
      : undefined;
  };
}

const keysOfSurface = {
  page: optional(reference('pages')),
  dialog: optional(reference('dialogs')),
};

/** The nearest key of both is `page`, but an author means the name of the widget. */
const OTHER_NAMES_OF_UID = { path: 'uid', name: 'uid' };

/** The validator checks the keys of the widget at the end of the batch, as the ones of a value. */
const decodeWidgetAsJson = mapOf(
  'key',
  decodeJson,
) as Decoder<unknown> as Decoder<AppWidgetToWrite>;

// The validator checks the content of a value at the end of the batch, so that one mistake has one
// message. Here a value is any JSON.
const operationDecoders: { [Name in OperationName]: Decoder<OperationOf<Name>> } = {
  add: operationDecoder('add', {
    op: required(oneOf(['add'])),
    path: required(decodeString),
    value: required(decodeJson),
  }),
  replace: operationDecoder('replace', {
    op: required(oneOf(['replace'])),
    path: required(decodeString),
    value: required(decodeJson),
  }),
  remove: operationDecoder('remove', {
    op: required(oneOf(['remove'])),
    path: required(decodeString),
  }),
  move: operationDecoder('move', {
    op: required(oneOf(['move'])),
    from: required(decodeString),
    path: required(decodeString),
  }),
  copy: operationDecoder('copy', {
    op: required(oneOf(['copy'])),
    from: required(decodeString),
    path: required(decodeString),
  }),
  test: operationDecoder('test', {
    op: required(oneOf(['test'])),
    path: required(decodeString),
    value: required(decodeJson),
  }),
  upsertWidget: widgetOperationDecoder<UpsertWidgetKeys>('upsertWidget', {
    op: required(oneOf(['upsertWidget'])),
    ...keysOfSurface,
    widget: required(decodeWidgetAsJson),
    parent: optional(decodeString),
    after: optional(decodeString),
    before: optional(decodeString),
  }),
  removeWidget: widgetOperationDecoder<RemoveWidgetKeys>(
    'removeWidget',
    {
      op: required(oneOf(['removeWidget'])),
      ...keysOfSurface,
      uid: required(decodeString),
    },
    OTHER_NAMES_OF_UID,
  ),
  setProps: widgetOperationDecoder<SetPropsKeys>(
    'setProps',
    {
      op: required(oneOf(['setProps'])),
      ...keysOfSurface,
      uid: required(decodeString),
      props: required(mapOf('prop', decodeJson)),
    },
    OTHER_NAMES_OF_UID,
  ),
};

/** Makes the decoder of a list in which each operation has one of the names. */
function listDecoderOf<Operation>(decoders: {
  readonly [name: string]: Decoder<Operation>;
}): Decoder<Operation[]> {
  const names = Object.keys(decoders);
  const decodeKnownName = oneOf(names);

  const decodeName: Decoder<string> = (input, place, context) => {
    if (input !== 'moveWidget') {
      return decodeKnownName(input, place, context);
    }
    // The nearest name is `removeWidget`, and an author that follows such a hint loses the widget.
    const expected = `one of ${names.map(quoteText).join(', ')}`;
    const hint =
      ' To move a widget, send an "upsertWidget" with the whole widget and "after", "before" or ' +
      '"parent".';
    reportWrongValue(context, 'INVALID_VALUE', place, expected, describeValue(input), hint);
    return undefined;
  };

  /**
   * The name of an operation decides its keys. With no valid name, nothing checks its other keys.
   */
  return arrayOf('operation', (input, place, context) => {
    if (!isPlainObject(input)) {
      return rejectType(context, place, OPERATION_EXPECTED, input);
    }
    const writtenName = valueOfKey(input, 'op');
    if (writtenName === undefined) {
      const hint = ` It is one of ${names.map(quoteText).join(', ')}.`;
      reportMissingKey(context, place.pointer, 'op', OPERATION_WITH_NO_NAME, hint);
      return undefined;
    }
    const namePlace = {
      pointer: childPointer(place.pointer, 'op'),
      name: `value of "op" on ${OPERATION_WITH_NO_NAME}`,
    };
    const name = decodeName(writtenName, namePlace, context);
    // The decoder of an operation reads the name again, and it accepts only its own name.
    return name === undefined ? undefined : decoders[name](input, place, context);
  });
}

const decodeOperationList = listDecoderOf<AppOperation>(operationDecoders);

/**
 * Makes the decoder of a batch that can have one more operation.
 *
 * @param name - The text of `op`.
 * @param decode - The decoder of the operation. It checks `op` too.
 * @returns The second argument of `decodeOperations`.
 */
export function listDecoderWith<Operation>(
  name: string,
  decode: Decoder<Operation>,
): Decoder<(AppOperation | Operation)[]> {
  return listDecoderOf<AppOperation | Operation>({ ...operationDecoders, [name]: decode });
}

function decodeBatch<Operation>(
  input: unknown,
  decodeList: Decoder<Operation[]>,
  context: DecodeContext,
): Operation[] | undefined {
  if (Array.isArray(input)) {
    return decodeList(input, BATCH_PLACE, context);
  }
  const hint = isPlainObject(input) ? ONE_OPERATION_HINT : '';
  return rejectType(context, BATCH_PLACE, 'an array of operations', input, hint);
}

/** The first part of the path of an issue is the index of the operation. */
function issueOfOperation(issue: AppIssue): AppOperationIssue {
  const [index] = partsOfPointer(issue.path);
  return index === undefined
    ? { ...issue, pathIn: 'operations' }
    : { ...issue, pathIn: 'operations', operation: Number(index) };
}

/**
 * Checks the form of a batch: a list of operations, each with its keys and no other key. It copies
 * the batch, so a later change of the input has no effect.
 *
 * @param input - The value to check.
 * @param decodeList - The result of `listDecoderWith`, for a batch with one more operation.
 * @returns The copy of the operations, or the faults of all operations. The list of the faults has
 * the limits of the decoder of a document.
 */
export function decodeOperations(input: unknown): DecodedBatch;
export function decodeOperations<Operation>(
  input: unknown,
  decodeList: Decoder<Operation[]>,
): DecodedBatch<Operation>;
export function decodeOperations(
  input: unknown,
  decodeList: Decoder<unknown[]> = decodeOperationList,
): DecodedBatch<unknown> {
  const context = newDecodeContext('a batch');
  const operations = decodeBatch(input, decodeList, context);
  return operations === undefined
    ? { ok: false, issues: reportedIssues(context).map(issueOfOperation) }
    : { ok: true, operations };
}
