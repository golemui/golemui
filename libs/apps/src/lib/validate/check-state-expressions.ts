import { reportCostlyIssue } from '../decode/decoders.js';
import { quoteText } from '../decode/describe-value.js';
import { childPointer } from '../decode/json-pointer.js';
import type { AppStates } from '../format/app-document.js';
import { checkRule, reasonOfRefusedText } from './check-expression.js';
import type { TextPlace } from './expression-use.js';
import type { Validation } from './validation.js';
import { surfaceWords } from './validation.js';

const NAME_SEPARATOR = ':';

/** The text that a form compiles for a state, with the result of its check. */
type JoinedText = {
  text: string;
  /** Why a form refuses the text, or `undefined` for a text that it accepts. */
  reason: string | undefined;
};

/** The text that a form compiles for a state, and the text for the nearest state above it. */
type JoinedState = { joined: JoinedText; above: JoinedText | undefined };

/**
 * Gives the text that a form compiles for a state: its expression in parentheses, after the text
 * of the state above it and `&&`.
 */
function joinedTextOf(expression: string, above: JoinedText | undefined): JoinedText {
  if (above?.reason !== undefined) {
    // A text that starts with a refused text needs no check, and the refused text can be long.
    return above;
  }
  const own = `(${expression})`;
  const text = above === undefined ? own : `${above.text} && ${own}`;
  return { text, reason: reasonOfRefusedText(text) };
}

/**
 * Gives the text that a form compiles for each state. The state `register` stands above the state
 * `register:adult`. A form leaves out a part of a name that is no state, and a state with an
 * empty text.
 *
 * A name can have a million parts, so nothing splits it. With a `:` after each name, the sorted
 * list has each state directly before the states below it.
 */
function joinedStatesOf(states: AppStates): Map<string, JoinedState> {
  const joinedStates = new Map<string, JoinedState>();
  const sortedStarts = Object.keys(states)
    .filter((name) => states[name] !== '')
    .map((name) => `${name}${NAME_SEPARATOR}`)
    .sort();
  const statesAbove: { start: string; joined: JoinedText }[] = [];
  for (const start of sortedStarts) {
    let nearest = statesAbove[statesAbove.length - 1];
    while (nearest !== undefined && !start.startsWith(nearest.start)) {
      statesAbove.pop();
      nearest = statesAbove[statesAbove.length - 1];
    }
    const name = start.slice(0, -NAME_SEPARATOR.length);
    const above = nearest?.joined;
    const joined = joinedTextOf(states[name], above);
    joinedStates.set(name, { joined, above });
    statesAbove.push({ start, joined });
  }
  return joinedStates;
}

/**
 * Checks the value of each state: one whole expression that gives a boolean, alone and in the
 * text that a form compiles for the state. That text joins the expression of the state with the
 * expressions of the states above it, each in parentheses and with `&&` between them. A text that
 * passes alone can fail there: the parentheses add two characters, a comment at the end hides the
 * closing one, and the joined text has the limits of one expression.
 *
 * @param states - The states of the page body.
 * @param validation - The state of the call.
 */
export function checkExpressionsOfStates(
  states: AppStates | undefined,
  validation: Validation,
): void {
  if (states === undefined) {
    return;
  }
  const { context, expressions, surface } = validation;
  const statesPointer = childPointer(surface.pointer, 'states');
  const names = Object.keys(states);
  const placeOf = (name: string): TextPlace => {
    return {
      pointer: childPointer(statesPointer, name),
      wordsOf: () => `state ${quoteText(name)} of ${surfaceWords(surface)}`,
      // A state reads the scope of the form, with no row.
      isInRow: false,
    };
  };
  const acceptedNames = names.filter((name) => checkRule(states[name], placeOf(name), expressions));
  const joinedStates = joinedStatesOf(states);
  for (const name of acceptedNames) {
    const { joined, above } = joinedStates.get(name) as JoinedState;
    const { reason } = joined;
    // The issue of the state above explains the fault of this state too.
    if (reason === undefined || above?.reason !== undefined) {
      continue;
    }
    const { pointer, wordsOf } = placeOf(name);
    reportCostlyIssue(context, 'INVALID_EXPRESSION', pointer, () => {
      const how =
        above === undefined
          ? 'a form reads the expression of a state in parentheses'
          : 'a form joins the expression of a state with the expressions of the states above it, ' +
            'each in parentheses and with "&&" between them';
      const start = `Invalid expression ${quoteText(states[name])} in ${wordsOf()}:`;
      return `${start} ${how}, and it refuses that text. ${reason}`;
    });
  }
}
