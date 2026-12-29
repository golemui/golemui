import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

// Some runtimes forbid code generation from strings: `eval` and `new Function` throw an
// EvalError. Node raises the same error from V8 when it runs with
// `--disallow-code-generation-from-strings`, so this spec needs no such runtime.
const LIBRARY_DIRECTORY = join(__dirname, '../../..');
const TSX_CLI_PATH = createRequire(__filename).resolve('tsx/cli');
const TSCONFIG_PATH = join(LIBRARY_DIRECTORY, 'tsconfig.json');
const FIXTURE_PATH = join(LIBRARY_DIRECTORY, 'tools/runtime-no-code-generation-fixture.ts');

// The child process starts Node and compiles TypeScript.
const CHILD_PROCESS_TIMEOUT = 60_000;

describe('the entry @golemui/apps/runtime without runtime code generation', () => {
  it(
    'runs a page body and an app in a process with no browser',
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
      expect(JSON.parse(child.stdout)).toEqual({
        // Proves that the child process ran with code generation disabled.
        codeGenerationBlocked: true,
        globalNamesOfBrowser: [],
        page: [{ name: 'Ada', at: '2026-01-01T09:00:00Z', lines: [{}, { price: 2 }] }, 4],
        app: ['Customer', 'Ada', { name: 'Ada' }],
        agent: [true, ['sensitiveInput'], 'closed'],
        handler: [
          'Names Ada!,Bob!',
          'Ada!,Bob!',
          'ORIGIN_NOT_ALLOWED',
          'INVALID_REQUEST_ARGS',
          ['refused', { card: '[redacted]' }],
          { count: 2, all: { card: '4111' } },
          'Saved yes',
        ],
      });
    },
    CHILD_PROCESS_TIMEOUT,
  );
});
