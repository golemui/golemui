/**
 * Writes the texts of the exports of `@golemui/apps/agent`, and prints them as JSON.
 * `agent/no-code-generation.spec.ts` runs it in a child process with
 * `--disallow-code-generation-from-strings`. With that V8 setting, `eval` and `new Function` throw
 * an EvalError, as in a runtime that forbids them.
 */
import {
  describeAppFormat,
  describeData,
  describeIssues,
  describePageFormat,
  describeWidgets,
} from '../src/agent';
import { FORMAT_OPTIONS } from '../src/lib/agent/describe-format.spec.utils';
import { issuesOfWrongBatch } from '../src/lib/agent/no-code-generation.spec.utils';
import { newDocument } from '../src/lib/operations/operations.spec.utils';

function isCodeGenerationBlocked(): boolean {
  try {
    new Function('return 1');
    return false;
  } catch {
    return true;
  }
}

console.log(
  JSON.stringify({
    codeGenerationBlocked: isCodeGenerationBlocked(),
    globalNamesOfBrowser: ['document', 'window', 'customElements'].filter(
      (name) => name in globalThis,
    ),
    issues: describeIssues(issuesOfWrongBatch(), { about: 'batch' }),
    data: describeData(newDocument()),
    appFormat: describeAppFormat({ ...FORMAT_OPTIONS, requests: { a: { args: {}, result: {} } } }),
    pageFormat: describePageFormat(FORMAT_OPTIONS),
    widgets: describeWidgets(['month'], FORMAT_OPTIONS),
  }),
);
