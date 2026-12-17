import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { AppCatalog } from '../catalog/app-catalog';
import type { AppResult } from '../issues/app-issue';
import type { AppPageBody } from './page-body';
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
};

describe('the entry @golemui/apps/validator without runtime code generation', () => {
  it(
    'checks a page body against a catalog when code generation from strings is disabled',
    () => {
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
      const [validResult, wrongResult] = report.results;
      expect(validResult).toEqual({ ok: true, value: report.pageBodies[0], issues: [] });
      expect(wrongResult.ok).toBe(false);
      expect(wrongResult.issues.map((issue) => [issue.code, issue.path])).toEqual([
        ['INVALID_VALUE', '/body/0/props/min'],
        ['INVALID_VALUE', '/body/0/props/size'],
        ['INVALID_VALUE', '/body/0/props/step'],
        ['INVALID_VALUE', '/body/0/props/presets/0/time'],
      ]);
      // The child process gives the same results as a process that allows code generation.
      expect(report.results).toEqual(
        report.pageBodies.map((pageBody) =>
          validatePageBody(pageBody, { catalog: report.catalog }),
        ),
      );
    },
    CHILD_PROCESS_TIMEOUT,
  );
});
