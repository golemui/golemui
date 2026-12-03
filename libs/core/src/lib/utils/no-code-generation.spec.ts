import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

// Some runtimes forbid code generation from strings: `eval` and `new Function` throw an
// EvalError. Node raises the same error from V8 when it runs with
// `--disallow-code-generation-from-strings`, so this spec needs no such runtime.
const CORE_DIRECTORY = join(__dirname, '../../..');
const TSX_CLI_PATH = createRequire(__filename).resolve('tsx/cli');
const TSCONFIG_PATH = join(CORE_DIRECTORY, 'tsconfig.json');
const FIXTURE_PATH = join(CORE_DIRECTORY, 'tools/no-code-generation-fixture.ts');

// The child process starts Node and compiles TypeScript.
const CHILD_PROCESS_TIMEOUT = 60_000;

type FixtureReport = {
  codeGenerationBlocked: boolean;
  results: {
    expression: string;
    policy: string;
    issueCount: number;
    hasTree: boolean;
    expected: unknown;
    value: unknown;
  }[];
};

describe('the expressions of core without runtime code generation', () => {
  it(
    'parses, checks, compiles and evaluates when code generation from strings is disabled',
    () => {
      const child = spawnSync(
        process.execPath,
        [TSX_CLI_PATH, '--tsconfig', TSCONFIG_PATH, FIXTURE_PATH],
        {
          encoding: 'utf8',
          env: { ...process.env, NODE_OPTIONS: '--disallow-code-generation-from-strings' },
        },
      );

      expect(child.status, child.stderr).toBe(0);
      const report = JSON.parse(child.stdout) as FixtureReport;
      // Proves that the child process ran with code generation disabled.
      expect(report.codeGenerationBlocked).toBe(true);
      expect(report.results.map((result) => result.policy)).toContain('warn');
      expect(report.results.map((result) => result.policy)).toContain('strict');
      for (const result of report.results) {
        const name = `${result.expression} (${result.policy})`;
        expect(result.issueCount, name).toBe(0);
        expect(result.hasTree, name).toBe(true);
        expect(result.value, name).toEqual(result.expected);
      }
    },
    CHILD_PROCESS_TIMEOUT,
  );
});
