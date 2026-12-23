/**
 * Applies every operation at every place of a document with the export of
 * `@golemui/apps/operations`, and prints the number of the accepted and of the refused batches as
 * JSON. `operations/no-code-generation.spec.ts` runs it in a child process with
 * `--disallow-code-generation-from-strings`. With that V8 setting, `eval` and `new Function` throw
 * an EvalError, as in a runtime that forbids them.
 */
import { applyAtEveryPlace } from '../src/lib/operations/every-place.spec.utils';
import { newDocument, OPTIONS } from '../src/lib/operations/operations.spec.utils';
import { applyOperations } from '../src/operations';

function isCodeGenerationBlocked(): boolean {
  try {
    new Function('return 1');
    return false;
  } catch {
    return true;
  }
}

const document = newDocument();

console.log(
  JSON.stringify({
    codeGenerationBlocked: isCodeGenerationBlocked(),
    globalNamesOfBrowser: ['document', 'window', 'customElements'].filter(
      (name) => name in globalThis,
    ),
    counts: applyAtEveryPlace(
      document,
      (batch) => applyOperations(document, batch, OPTIONS),
      () => undefined,
    ),
  }),
);
