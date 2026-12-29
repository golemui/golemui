import {
  type Decoder,
  decodeJson,
  oneOf,
  reference,
  reportWrongValue,
  required,
  strictObject,
} from '../../decode/decoders.js';
import { describeValue } from '../../decode/describe-value.js';
import { childPointer } from '../../decode/json-pointer.js';
import type { AppStateReference } from '../../format/references.js';
import type { AppOperation } from '../../operations/app-operation.js';
import { decodeOperations, listDecoderWith } from '../../operations/decode-operations.js';
import { partsOfPointer } from '../../operations/parse-pointer.js';
import { DOT_PATH_EXPECTED, dotPathFault } from '../../validate/check-paths.js';
import { APP_PATH_EXPECTED } from '../../validate/check-steps.js';
import type { AppRuntimeOperationIssue, SetAppOperation } from '../app-runtime-operation.js';
import { idOfReference } from '../state/app-scope.js';

/** An operation that writes a live value, with its number in the complete batch. */
export type LiveWrite = {
  readonly operation: number;
  readonly path: AppStateReference;
  readonly value: SetAppOperation['value'];
};

/** The two kinds of operations of a batch. The ones for the document apply first. */
export type AgentBatch = {
  readonly documentOperations: readonly AppOperation[];
  /** The number of each one of `documentOperations` in the complete batch. */
  readonly numbers: readonly number[];
  readonly liveWrites: readonly LiveWrite[];
};

type DecodedAgentBatch =
  | { readonly ok: true; readonly batch: AgentBatch }
  | { readonly ok: false; readonly issues: AppRuntimeOperationIssue[] };

const decodeAppPath: Decoder<AppStateReference> = (input, place, context) => {
  const path = reference('app')(input, place, context);
  const fault = path === undefined ? undefined : dotPathFault(idOfReference(path));
  if (fault === undefined) {
    return path;
  }
  const expected = fault === DOT_PATH_EXPECTED ? APP_PATH_EXPECTED : fault;
  reportWrongValue(context, 'INVALID_VALUE', place, expected, describeValue(path));
  return undefined;
};

const decodeSetApp = strictObject<SetAppOperation>({
  expected: 'an operation object',
  owner: 'operation "setApp"',
  shape: {
    op: required(oneOf(['setApp'])),
    path: required(decodeAppPath),
    value: required(decodeJson),
  },
});

const decodeList = listDecoderWith('setApp', decodeSetApp);

/**
 * Gives the issues of a part of a batch the numbers of the complete batch, because the author of
 * the batch counts all its operations.
 *
 * @param issues - The issues with the numbers of the part.
 * @param numbers - The number in the complete batch of each operation of the part.
 * @returns New issues. An issue with no operation stays as it is.
 */
export function withCompleteNumbers<Issue extends AppRuntimeOperationIssue>(
  issues: readonly Issue[],
  numbers: readonly number[],
): Issue[] {
  return issues.map((issue) => {
    if (issue.operation === undefined) {
      return issue;
    }
    const operation = numbers[issue.operation];
    const [, ...partsBelow] = issue.pathIn === 'operations' ? partsOfPointer(issue.path) : [];
    const path =
      issue.pathIn === 'operations'
        ? partsBelow.reduce(childPointer, childPointer('', operation))
        : issue.path;
    return { ...issue, operation, path };
  });
}

/**
 * Checks the form of a batch for a running app, and copies it. So a later change of the input has
 * no effect.
 *
 * @param input - The value that the agent sent.
 * @returns The operations of the two kinds, or the faults of all operations in their order.
 */
export function decodeAgentBatch(input: unknown): DecodedAgentBatch {
  const decoded = decodeOperations(input, decodeList);
  if (!decoded.ok) {
    return decoded;
  }
  const documentOperations: AppOperation[] = [];
  const numbers: number[] = [];
  const liveWrites: LiveWrite[] = [];
  decoded.operations.forEach((written, operation) => {
    if (written.op === 'setApp') {
      liveWrites.push({ operation, path: written.path, value: written.value });
    } else {
      documentOperations.push(written);
      numbers.push(operation);
    }
  });
  return { ok: true, batch: { documentOperations, numbers, liveWrites } };
}
