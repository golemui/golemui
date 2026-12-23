import type { DecodeContext, Decoder, Place, Shape } from '../decode/decoders.js';
import {
  arrayOf,
  decodeJson,
  decodeString,
  newDecodeContext,
  oneOf,
  rejectType,
  reportedIssues,
  reportMissingKey,
  required,
  strictObject,
} from '../decode/decoders.js';
import { isPlainObject, quoteText, valueOfKey } from '../decode/describe-value.js';
import { childPointer } from '../decode/json-pointer.js';
import type { AppIssue } from '../issues/app-issue.js';
import type { AppOperation } from './app-operation.js';
import type { AppOperationIssue } from './operation-issue.js';
import { partsOfPointer } from './parse-pointer.js';

type OperationName = AppOperation['op'];
type OperationOf<Name extends OperationName> = Extract<AppOperation, { op: Name }>;

/** The operations of a batch, or the faults of its form. */
export type DecodedBatch =
  | { ok: true; operations: AppOperation[] }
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
};

const OPERATION_NAMES = Object.keys(operationDecoders) as OperationName[];
const decodeName = oneOf(OPERATION_NAMES);

/** The name of an operation decides its keys. With no valid name, nothing checks its other keys. */
const decodeOperation: Decoder<AppOperation> = (input, place, context) => {
  if (!isPlainObject(input)) {
    return rejectType(context, place, OPERATION_EXPECTED, input);
  }
  const writtenName = valueOfKey(input, 'op');
  if (writtenName === undefined) {
    const hint = ` It is one of ${OPERATION_NAMES.map(quoteText).join(', ')}.`;
    reportMissingKey(context, place.pointer, 'op', OPERATION_WITH_NO_NAME, hint);
    return undefined;
  }
  const namePlace = {
    pointer: childPointer(place.pointer, 'op'),
    name: `value of "op" on ${OPERATION_WITH_NO_NAME}`,
  };
  const name = decodeName(writtenName, namePlace, context);
  // The decoder of an operation reads the name again, and it accepts only its own name.
  return name === undefined ? undefined : operationDecoders[name](input, place, context);
};

const decodeOperationList = arrayOf('operation', decodeOperation);

function decodeBatch(input: unknown, context: DecodeContext): AppOperation[] | undefined {
  if (Array.isArray(input)) {
    return decodeOperationList(input, BATCH_PLACE, context);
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
 * @returns The copy of the operations, or the faults of all operations. The list of the faults has
 * the limits of the decoder of a document.
 */
export function decodeOperations(input: unknown): DecodedBatch {
  const context = newDecodeContext('a batch');
  const operations = decodeBatch(input, context);
  return operations === undefined
    ? { ok: false, issues: reportedIssues(context).map(issueOfOperation) }
    : { ok: true, operations };
}
