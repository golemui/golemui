import { didYouMean } from '../decode/decoders.js';
import { quoteText } from '../decode/describe-value.js';
import { checkWrittenValue } from './check-args.js';
import type { DeclaredArg } from './checked-options.js';
import type { ExpressionScope } from './expression-scope.js';
import type { ExpressionRead } from './expression-tree.js';
import { writtenValueOf } from './expression-tree.js';
import type { ExpressionUse } from './expression-use.js';
import { isFirstCheck, reportOnce } from './expression-use.js';
import { listedNamesSentence, MOST_LISTED_NAMES, namesForHint } from './validation.js';

function countOfArgs(count: number): string {
  if (count === 0) {
    return 'no arg';
  }
  return count === 1 ? '1 arg' : `${count} args`;
}

/** The sentence that lists the args of a function. It starts with a space. */
function argsSentence(args: readonly DeclaredArg[]): string {
  if (args.length === 0) {
    return ' The function takes no arg.';
  }
  const names = args.map((arg) => (arg.optional === true ? `${arg.name} (optional)` : arg.name));
  return ` Args of the function: ${names.join(', ')}.`;
}

/**
 * Checks a read of `$fn` against the functions of the host: the name is a declared function,
 * and a call gives the args that the function declares. An arg that the expression writes out
 * has the type of its schema. An arg that the expression reads or computes passes.
 *
 * With no list of the host, the function checks nothing. A function with no `args` gets only
 * the check of its name.
 *
 * @param read - A read of the name `$fn`.
 * @param use - The expression, for the issues.
 * @param scope - What the place of the expression reads.
 * @example
 * // With functions = { sumOf: { args: [{ name: 'lines', schema: { type: 'array' } }] } }:
 * // "$fn.sumOff($form.lines)" gives UNKNOWN_FUNCTION, and "$fn.sumOf()" gives INVALID_VALUE.
 */
export function checkReadOfFunction(
  read: ExpressionRead,
  use: ExpressionUse,
  scope: ExpressionScope,
): void {
  const { functions } = scope;
  if (functions === undefined || read.keys.length === 0) {
    return;
  }
  const name = String(read.keys[0]);
  if (!Object.hasOwn(functions, name)) {
    reportOnce(use, 'UNKNOWN_FUNCTION', [name], () => {
      const names = Object.keys(functions);
      const declared = listedNamesSentence(
        'Functions of the host',
        names.slice(0, MOST_LISTED_NAMES),
        names.length,
        ' The host has no functions.',
      );
      const start = `Unknown function ${quoteText(name)} in ${use.subjectOf()}.`;
      return `${start}${declared}${didYouMean(name, namesForHint(names))}`;
    });
    return;
  }
  const { args } = functions[name];
  const writtenArgs = read.callArgs;
  // A read with more keys, such as `$fn.sumOf.length`, is no call of the function.
  if (args === undefined || writtenArgs === undefined || read.keys.length !== 1) {
    return;
  }
  const neededCount = args.filter((arg) => arg.optional !== true).length;
  if (writtenArgs.length < neededCount || writtenArgs.length > args.length) {
    reportOnce(use, 'INVALID_VALUE', [name, writtenArgs.length], () => {
      const expected =
        neededCount === args.length
          ? countOfArgs(args.length)
          : `${neededCount} to ${args.length} args`;
      const start = `Invalid call of the function ${quoteText(name)} in ${use.subjectOf()}:`;
      const got = countOfArgs(writtenArgs.length);
      return `${start} expected ${expected}, got ${got}.${argsSentence(args)}`;
    });
    return;
  }
  writtenArgs.forEach((writtenArg, index) => {
    const written = writtenValueOf(writtenArg);
    if (written === undefined) {
      return;
    }
    // Two equal calls have the same issues. The value is short, because the expression is.
    if (!isFirstCheck(use, ['arg', name, index, written.value])) {
      return;
    }
    const arg = args[index];
    const wordsOf = () => {
      return `arg ${quoteText(arg.name)} of the function ${quoteText(name)} in ${use.subjectOf()}`;
    };
    checkWrittenValue(written.value, arg.schema, use.pointer, wordsOf, scope);
  });
}
