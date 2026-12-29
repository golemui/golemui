import { errorCodes, type State, type WidgetError } from '@golemui/core';
import { getFormEventRow, instancesByUid } from '@golemui/core/internals';
import { childPointer } from '../../decode/json-pointer.js';
import type { DialogReference, PageReference } from '../../format/references.js';
import type { AppRuntimeIssue, AppRuntimeIssueCode, AppWidgetError } from '../app-runtime-issue.js';
import { WHERE_CAUSE_IS } from '../secrets/cause-of-expression.js';

/** The page or dialog of an issue. One page body has none of the two keys. */
export type IssuePlace = { readonly page?: PageReference; readonly dialog?: DialogReference };

/** What the messages and the pointers of the issues of one page need. */
export type ErrorContext = {
  readonly place: IssuePlace;
  /** The JSON Pointer of the page or dialog in the document. It is empty for one page body. */
  readonly pointer: string;
  /** The JSON Pointer of each widget from the page, by its name. */
  readonly pointers: ReadonlyMap<string, string>;
};

/**
 * The words for a code of core. Another code gets general words. The cause itself can have a value
 * that the user typed.
 */
const FAULTS: { readonly [code: number]: string } = {
  [errorCodes.calculateWidgetFlagsError]: 'the condition throws',
  [errorCodes.resolveStringInterpolationError]: 'the expression throws',
  [errorCodes.expressionRejectedError]: 'the expression is not allowed, or it needs too much work',
  [errorCodes.valueTooLargeError]: 'the value is too large',
  [errorCodes.computationTooLargeError]:
    'the expressions of the page need too much work, and the page did not reach this widget',
  [errorCodes.validationError]: 'the validator throws',
};

/** Core writes the cause of these codes for each host, because it has no value of the page. */
const CAUSE_IS_IN_CONSOLE: readonly number[] = [
  errorCodes.expressionRejectedError,
  errorCodes.valueTooLargeError,
  errorCodes.computationTooLargeError,
];

const CODES: { readonly [code: number]: AppRuntimeIssueCode } = {
  [errorCodes.valueTooLargeError]: 'VALUE_TOO_LARGE',
  [errorCodes.computationTooLargeError]: 'COMPUTATION_TOO_LARGE',
};

/**
 * Names the page or dialog in a message.
 *
 * @param place - The page or dialog.
 * @returns For example ` of the page "order"`, or an empty text for one page body.
 */
export function wordsForPlace({ page, dialog }: IssuePlace): string {
  const reference = dialog ?? page;
  const kind = dialog === undefined ? 'page' : 'dialog';
  return reference === undefined
    ? ''
    : ` of the ${kind} "${reference.slice(reference.indexOf('.') + 1)}"`;
}

/**
 * Removes the row indexes from the uid of a widget, so that the name is the one of the document.
 *
 * @param uid - The uid in the form, such as `price[2]`.
 * @param rowIndexes - The index of each row around the widget.
 * @returns For example `price`.
 */
export function nameWithoutRows(uid: string, rowIndexes: readonly number[]): string {
  const suffix = rowIndexes.map((index) => `[${index}]`).join('');
  return suffix !== '' && uid.endsWith(suffix) ? uid.slice(0, -suffix.length) : uid;
}

/**
 * Gives the key `path` of an issue about a widget.
 *
 * @param name - The name of the widget, with no row index.
 * @param context - The page or dialog.
 * @returns An object with the JSON Pointer of the widget. It is empty for an unknown widget.
 */
export function pointerOfWidget(
  name: string,
  { pointer, pointers }: Pick<ErrorContext, 'pointer' | 'pointers'>,
): { path?: string } {
  const widgetPointer = pointers.get(name);
  return widgetPointer === undefined ? {} : { path: `${pointer}${widgetPointer}` };
}

function widgetErrorEntry(
  uid: string,
  { code, field }: WidgetError,
  state: State,
  context: ErrorContext,
): AppWidgetError {
  const row = getFormEventRow(state, uid);
  const name = nameWithoutRows(uid, row?.indexes ?? []);
  const words = field === undefined ? '' : ` in ${JSON.stringify(field)}`;
  return {
    code: CODES[code] ?? 'WIDGET_ERROR',
    severity: 'error',
    message:
      // The complete name, because two issues with one message count as one fault.
      `The widget ${JSON.stringify(name)}${wordsForPlace(context.place)} has an error${words}: ` +
      `${FAULTS[code] ?? 'the value cannot be computed'}. ` +
      `${CAUSE_IS_IN_CONSOLE.includes(code) ? 'The form component writes the cause to the console.' : WHERE_CAUSE_IS}`,
    ...pointerOfWidget(name, context),
    ...context.place,
    uid: name,
    ...(row === undefined ? {} : { row }),
  };
}

/**
 * Lists the widgets that have an error now, in the order of the document.
 *
 * @param state - The state of the form.
 * @param context - The page or dialog.
 * @returns A new list. No text of it has a value that the user typed.
 */
export function widgetErrorsOf(state: State, context: ErrorContext): AppWidgetError[] {
  const positions = new Map([...instancesByUid(state.instances).keys()].map((uid, i) => [uid, i]));
  return Object.entries(state.instances.errors)
    .sort(([first], [second]) => (positions.get(first) ?? 0) - (positions.get(second) ?? 0))
    .map(([uid, error]) => widgetErrorEntry(uid, error, state, context));
}

/**
 * Gives one issue for each fault of a list of errors. A widget in a repeater has one issue for all
 * its rows, and a computation that was too large has one issue for all widgets.
 *
 * @param errors - The errors of now.
 * @param isStoppedAtLimit - The last computation of the form was too large.
 * @param context - The page or dialog.
 * @returns The issue of each fault, by a text that is the same while the fault lasts.
 */
export function issuesOfErrors(
  errors: readonly AppWidgetError[],
  isStoppedAtLimit: boolean,
  { place, pointer }: ErrorContext,
): ReadonlyMap<string, AppRuntimeIssue> {
  const issues = new Map<string, AppRuntimeIssue>();
  for (const { row: _row, ...issue } of errors) {
    const key = issue.code === 'COMPUTATION_TOO_LARGE' ? issue.code : issue.message;
    if (!issues.has(key)) {
      issues.set(key, issue);
    }
  }
  if (isStoppedAtLimit && !issues.has('COMPUTATION_TOO_LARGE')) {
    issues.set('COMPUTATION_TOO_LARGE', {
      code: 'COMPUTATION_TOO_LARGE',
      severity: 'error',
      message: `The expressions${wordsForPlace(place)} need too much work.`,
      ...(pointer === '' ? {} : { path: pointer }),
      ...place,
    });
  }
  return issues;
}

/**
 * Gives the JSON Pointer of a page or dialog in its document.
 *
 * @param place - The page or dialog.
 * @returns For example `/pages/order`, or an empty text for one page body.
 */
export function pointerOfPlace({ page, dialog }: IssuePlace): string {
  const [kind, reference] = dialog === undefined ? ['pages', page] : ['dialogs', dialog];
  return reference === undefined
    ? ''
    : childPointer(childPointer('', kind), reference.slice(reference.indexOf('.') + 1));
}
