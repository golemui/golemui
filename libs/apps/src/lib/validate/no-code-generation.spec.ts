import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { AppCatalog } from '../catalog/app-catalog';
import type { AppDocument } from '../format/app-document';
import type { AppResult } from '../issues/app-issue';
import type { AppPageBody } from './page-body';
import type { ValidateAppDocumentOptions } from './validate-app-document';
import { validateAppDocument } from './validate-app-document';
import { validatePageBody } from './validate-page-body';

// Some runtimes forbid code generation from strings: `eval` and `new Function` throw an
// EvalError. Node raises the same error from V8 when it runs with
// `--disallow-code-generation-from-strings`, so this spec needs no such runtime.
const LIBRARY_DIRECTORY = join(__dirname, '../../..');
const TSX_CLI_PATH = createRequire(__filename).resolve('tsx/cli');
const TSCONFIG_PATH = join(LIBRARY_DIRECTORY, 'tsconfig.json');
const FIXTURE_PATH = join(LIBRARY_DIRECTORY, 'tools/validator-no-code-generation-fixture.ts');

// The child process starts Node and compiles TypeScript.
const CHILD_PROCESS_TIMEOUT = 60_000;

type FixtureReport = {
  codeGenerationBlocked: boolean;
  catalog: AppCatalog;
  pageBodies: unknown[];
  results: AppResult<AppPageBody>[];
  documentOptions: ValidateAppDocumentOptions;
  documents: unknown[];
  documentResults: AppResult<AppDocument>[];
};

/** Runs the fixture in a child process that forbids code generation, and gives what it printed. */
function reportOfFixture(): FixtureReport {
  const child = spawnSync(
    process.execPath,
    [TSX_CLI_PATH, '--tsconfig', TSCONFIG_PATH, FIXTURE_PATH],
    {
      encoding: 'utf8',
      env: { ...process.env, NODE_OPTIONS: '--disallow-code-generation-from-strings' },
      // spawnSync blocks the test worker, so the timeout of the test cannot stop the child.
      timeout: CHILD_PROCESS_TIMEOUT,
    },
  );

  expect(child.error).toBeUndefined();
  expect(child.status, child.stderr).toBe(0);
  const report = JSON.parse(child.stdout) as FixtureReport;
  // Proves that the child process ran with code generation disabled.
  expect(report.codeGenerationBlocked).toBe(true);
  return report;
}

describe('the entry @golemui/apps/validator without runtime code generation', () => {
  it(
    'checks a page body against a catalog when code generation from strings is disabled',
    () => {
      const report = reportOfFixture();
      const [validResult, wrongResult] = report.results;
      expect(validResult).toEqual({ ok: true, value: report.pageBodies[0], issues: [] });
      expect(wrongResult.ok).toBe(false);
      expect(wrongResult.issues.map((issue) => [issue.code, issue.path])).toEqual([
        ['ROOT_NOT_ALLOWED', '/states/late'],
        ['INVALID_VALUE', '/body/0/props/min'],
        ['INVALID_VALUE', '/body/0/props/size'],
        ['INVALID_VALUE', '/body/0/props/step'],
        ['INVALID_VALUE', '/body/0/props/presets/0/time'],
        ['INVALID_EXPRESSION', '/body/0/label'],
        ['INVALID_EXPRESSION', '/body/1/props/template/children/0/label/params/count'],
        ['INVALID_EXPRESSION', '/body/1/props/template/children/0/include/when'],
      ]);
      // The rule itself is right. Only its text for one row is too large.
      expect(wrongResult.issues.at(-1)?.message).toContain('a form reads a row by its index');
      // The child process gives the same results as a process that allows code generation.
      expect(report.results).toEqual(
        report.pageBodies.map((pageBody) =>
          validatePageBody(pageBody, { catalog: report.catalog }),
        ),
      );
    },
    CHILD_PROCESS_TIMEOUT,
  );

  it(
    'checks an app document when code generation from strings is disabled',
    () => {
      const report = reportOfFixture();
      const [validResult, wrongResult] = report.documentResults;
      expect(validResult).toEqual({ ok: true, value: report.documents[0], issues: [] });
      expect(wrongResult.ok).toBe(false);
      expect(wrongResult.issues.map((issue) => [issue.code, issue.path])).toEqual([
        ['UNKNOWN_VALIDATOR', '/pages/slots/body/0/validator/before'],
        ['INVALID_VALUE', '/pages/slots/body/0/defaultValue'],
        ['INVALID_VALUE', '/pages/slots/body/1/children'],
        ['ORIGIN_NOT_ALLOWED', '/pages/slots/body/1/children/0/props/src'],
        ['DUPLICATE_ROUTE', '/pages/otherSlot/path'],
        ['INVALID_VALUE', '/pages/week/path'],
        ['UNKNOWN_FUNCTION', '/pages/week/title'],
        ['INVALID_TYPE', '/handlers/book/0/args/seats'],
        ['INVALID_VALUE', '/handlers/book/0/args/room'],
        ['MISSING_KEY', '/handlers/book/0/args/start'],
        ['UNKNOWN_APP_KEY', '/handlers/book/1/path'],
        ['ROOT_NOT_ALLOWED', '/handlers/book/1/value'],
        ['MISSING_KEY', '/handlers/book/2/params/id'],
      ]);
      // The child process gives the same results as a process that allows code generation.
      expect(report.documentResults).toEqual(
        report.documents.map((document) => validateAppDocument(document, report.documentOptions)),
      );
    },
    CHILD_PROCESS_TIMEOUT,
  );
});
