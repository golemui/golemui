import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { readValidDocuments, readWrongDocuments } from '../fixtures/fixtures.spec.utils';
import type { AppIssue } from '../issues/app-issue';

// Some runtimes forbid code generation from strings: `eval` and `new Function` throw an
// EvalError. Node raises the same error from V8 when it runs with
// `--disallow-code-generation-from-strings`, so this spec needs no such runtime.
const LIBRARY_DIRECTORY = join(__dirname, '../../..');
const TSX_CLI_PATH = createRequire(__filename).resolve('tsx/cli');
const TSCONFIG_PATH = join(LIBRARY_DIRECTORY, 'tsconfig.json');
const FIXTURE_PATH = join(LIBRARY_DIRECTORY, 'tools/no-code-generation-fixture.ts');
const FIXTURES_DIRECTORY = join(LIBRARY_DIRECTORY, 'src/lib/fixtures');

// The child process starts Node and compiles TypeScript.
const CHILD_PROCESS_TIMEOUT = 60_000;

type DocumentReport = { name: string; ok: boolean; issues: AppIssue[] };

type FixtureReport = {
  codeGenerationBlocked: boolean;
  validDocuments: DocumentReport[];
  wrongDocuments: DocumentReport[];
};

describe('the decoder without runtime code generation', () => {
  it(
    'upgrades and decodes every fixture when code generation from strings is disabled',
    () => {
      const child = spawnSync(
        process.execPath,
        [TSX_CLI_PATH, '--tsconfig', TSCONFIG_PATH, FIXTURE_PATH, FIXTURES_DIRECTORY],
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
      expect(report.validDocuments).toEqual(
        readValidDocuments().map((fixture) => ({ name: fixture.name, ok: true, issues: [] })),
      );
      expect(report.wrongDocuments).toEqual(
        readWrongDocuments().map((fixture) => ({
          name: fixture.name,
          ok: false,
          issues: fixture.issues,
        })),
      );
    },
    CHILD_PROCESS_TIMEOUT,
  );
});
