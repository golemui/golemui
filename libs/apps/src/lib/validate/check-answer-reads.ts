import { didYouMean, reportCostlyIssue, reportWarning } from '../decode/decoders.js';
import type { PlainObject } from '../decode/describe-value.js';
import { quoteText } from '../decode/describe-value.js';
import type { TypeWithNoKeys, UnknownAnswerKey } from './answer-keys.js';
import { unknownKeyOfAnswer, unknownKeyOfPick } from './answer-keys.js';
import type { DocumentRules } from './document-rules.js';
import type { ExpressionRead } from './expression-tree.js';
import type { ExpressionUse } from './expression-use.js';
import { isFirstCheck } from './expression-use.js';
import { firstNamesOf, listedNamesSentence, namesForHint } from './validation.js';

const CODE = 'UNKNOWN_ANSWER_KEY';
/** At most this number of declared keys stands in one message. */
const MOST_LISTED_KEYS = 20;
const REQUEST_PREFIX = 'requests.';
/** The words for a value that has no keys, and what a read can have after it. */
const WORDS_OF_TYPE: { readonly [Type in TypeWithNoKeys]: string } = {
  array: 'a list, which has no such key. An index such as [0] reads an item',
  string: 'a text, which has no such key',
  number: 'a number, which has no such key',
  integer: 'a number, which has no such key',
  boolean: 'true or false, which has no such key',
  null: 'only null, which has no keys',
};

/** The declared answer of one request. */
type DeclaredAnswer = { readonly requestId: string; readonly result: PlainObject };

/**
 * Gives the id in a reference to a request. The rule of the reference reports a wrong one.
 *
 * @param reference - The written reference, such as `requests.customers.list`.
 * @returns The id, such as `customers.list`.
 */
export function requestIdOf(reference: string): string {
  return reference.slice(REQUEST_PREFIX.length);
}

function declaredAnswerOf(
  requestId: string,
  { declaredRequests = {} }: DocumentRules,
): DeclaredAnswer | undefined {
  const result = Object.hasOwn(declaredRequests, requestId)
    ? declaredRequests[requestId].result
    : undefined;
  return result === undefined ? undefined : { requestId, result };
}

function report(rules: DocumentRules, pointer: string, messageOf: () => string): void {
  const reportIssue = rules.wrongAnswerReadIs === 'warning' ? reportWarning : reportCostlyIssue;
  reportIssue(rules.context, CODE, pointer, messageOf);
}

/** Says why the answer has no such key, with the declared keys and a hint. */
function causeWords(key: string, { declared }: UnknownAnswerKey, requestId: string): string {
  const start = `the result of request ${quoteText(requestId)} declares`;
  if ('type' in declared) {
    return `${start} ${WORDS_OF_TYPE[declared.type]}.`;
  }
  const { keys } = declared;
  const listedKeys = firstNamesOf(keys, MOST_LISTED_KEYS);
  const noKey = ' It declares no key there.';
  const listed = listedNamesSentence('Declared keys', listedKeys, keys.length, noKey);
  return `${start} no such key.${listed}${didYouMean(key, namesForHint(keys))}`;
}

/** Checks the keys that a read has after an answer. */
function checkKeysOfAnswer(
  { requestId, result }: DeclaredAnswer,
  /** What has the answer, for the message and to compare two reads. */
  owner: { words: () => string; id: string },
  read: ExpressionRead,
  /** Says that another issue tells this fault. */
  isKnownFault: (keysBefore: readonly (string | number)[], key: string) => boolean,
  use: ExpressionUse,
  rules: DocumentRules,
): void {
  // The name of the scope has two keys before the answer, or one for the result of a step.
  const keys = read.keys.slice(read.name === '$results' ? 1 : 2);
  const isCalled = read.callArgs !== undefined;
  const unknown = unknownKeyOfAnswer(result, keys, isCalled, rules.answerSchemas);
  if (unknown === undefined) {
    return;
  }
  const keysBefore = keys.slice(0, unknown.index);
  const key = String(keys[unknown.index]);
  if (
    isKnownFault(keysBefore, key) ||
    !isFirstCheck(use, [CODE, read.name, owner.id, ...keysBefore, key])
  ) {
    return;
  }
  report(rules, use.pointer, () => {
    const place = keysBefore.length === 0 ? '' : ` below ${quoteText(keysBefore.join('.'))}`;
    const start = `Unknown key ${quoteText(key)}${place} of ${owner.words()}`;
    return `${start} in ${use.subjectOf()}: ${causeWords(key, unknown, requestId)}`;
  });
}

/**
 * Checks a read of `$sources.<id>.data.<key>` against the `result` of the request of the source.
 *
 * @param sourceId - The id of a source of the document.
 * @param read - The read.
 * @param pickedKeys - The items of `pick` of the source, or `undefined` for a source with none. A
 * wrong item has its own issue, so a read of its key gets no second one.
 * @param use - The expression, for the issue.
 * @param rules - The state of the call.
 * @example
 * checkDataOfSource('customers', read, undefined, use, rules);
 * // UNKNOWN_ANSWER_KEY: Unknown key "companyName" of the data of source "customers" in ...
 */
export function checkDataOfSource(
  sourceId: string,
  read: ExpressionRead,
  pickedKeys: ReadonlySet<string> | undefined,
  use: ExpressionUse,
  rules: DocumentRules,
): void {
  const source = rules.document.sources?.[sourceId];
  if (source === undefined || read.keys.length < 3 || read.keys[1] !== 'data') {
    return;
  }
  const answer = declaredAnswerOf(requestIdOf(source.request), rules);
  if (answer === undefined) {
    return;
  }
  const { result } = answer;
  const owner = { id: sourceId, words: () => `the data of source ${quoteText(sourceId)}` };
  const isWrongItemOfPick = (keysBefore: readonly (string | number)[], key: string) =>
    pickedKeys !== undefined &&
    pickedKeys.has(key) &&
    keysBefore.length <= 1 &&
    unknownKeyOfPick(result, key, rules.answerSchemas)?.index === keysBefore.length;
  checkKeysOfAnswer(answer, owner, read, isWrongItemOfPick, use, rules);
}

/**
 * Checks a read of `$results.<id>.<key>` against the `result` of the request of the step.
 *
 * @param stepId - The id of a step that stands before the step of the expression.
 * @param requestId - The id of the request of that step.
 * @param read - The read.
 * @param use - The expression, for the issue.
 * @param rules - The state of the call.
 */
export function checkResultOfStep(
  stepId: string,
  requestId: string,
  read: ExpressionRead,
  use: ExpressionUse,
  rules: DocumentRules,
): void {
  const answer = declaredAnswerOf(requestId, rules);
  if (answer !== undefined) {
    const owner = { id: stepId, words: () => `the result of step ${quoteText(stepId)}` };
    checkKeysOfAnswer(answer, owner, read, () => false, use, rules);
  }
}

/**
 * Checks one item of the `pick` of a source against the `result` of the request of the source.
 *
 * @param sourceId - The id of the source.
 * @param requestId - The id of the request of the source.
 * @param item - An item that has the form of a key.
 * @param pointer - The JSON Pointer of the item.
 * @param rules - The state of the call.
 */
export function checkItemOfPick(
  sourceId: string,
  requestId: string,
  item: string,
  pointer: string,
  rules: DocumentRules,
): void {
  const answer = declaredAnswerOf(requestId, rules);
  const unknown =
    answer === undefined ? undefined : unknownKeyOfPick(answer.result, item, rules.answerSchemas);
  if (unknown !== undefined) {
    report(rules, pointer, () => {
      const start = `Unknown key ${quoteText(item)} in "pick" of source ${quoteText(sourceId)}`;
      // The reads of the key get no issue of their own, so the message names them.
      return `${start}: ${causeWords(item, unknown, requestId)} Correct each read of this key too.`;
    });
  }
}
