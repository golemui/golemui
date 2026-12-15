/**
 * Decodes every fixture document with the exports of `@golemui/apps`, and prints the results
 * as JSON. `no-code-generation.spec.ts` runs it in a child process with
 * `--disallow-code-generation-from-strings`. With that V8 setting, `eval` and `new Function`
 * throw an EvalError, as in a runtime that forbids them.
 *
 * The spec gives the folder of the fixtures as the first argument, because this file runs as
 * an ES module and as a CommonJS module, and no name for its own folder exists in both.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { decodeAppDocument, upgradeAppDocument } from '../src/index';

type WrongDocumentCase = { name: string; document: unknown };

function isCodeGenerationBlocked(): boolean {
  try {
    new Function('return 1');
    return false;
  } catch {
    return true;
  }
}

function readJsonFiles(directory: string): { name: string; content: unknown }[] {
  return readdirSync(directory)
    .filter((file) => file.endsWith('.json'))
    .sort()
    .map((file) => ({
      name: basename(file, '.json'),
      content: JSON.parse(readFileSync(join(directory, file), 'utf8')),
    }));
}

const fixturesDirectory = process.argv[2];

const validDocuments = readJsonFiles(join(fixturesDirectory, 'valid')).map((file) => {
  const upgraded = upgradeAppDocument(file.content);
  const result = decodeAppDocument(upgraded.ok ? upgraded.value : undefined);
  return { name: file.name, ok: result.ok, issues: result.issues };
});

const wrongDocuments = readJsonFiles(join(fixturesDirectory, 'invalid')).flatMap((file) =>
  (file.content as WrongDocumentCase[]).map((wrongCase) => {
    const result = decodeAppDocument(wrongCase.document);
    return { name: `${file.name}: ${wrongCase.name}`, ok: result.ok, issues: result.issues };
  }),
);

console.log(
  JSON.stringify({
    codeGenerationBlocked: isCodeGenerationBlocked(),
    validDocuments,
    wrongDocuments,
  }),
);
