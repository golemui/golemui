import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { applyOperations } from './apply-operations';
import { applyAtEveryPlace } from './every-place.spec.utils';
import { newDocument, OPTIONS } from './operations.spec.utils';

const LIBRARY_DIRECTORY = join(__dirname, '../../..');
const TSX_CLI_PATH = createRequire(__filename).resolve('tsx/cli');
const TSCONFIG_PATH = join(LIBRARY_DIRECTORY, 'tsconfig.json');
const FIXTURE_PATH = join(LIBRARY_DIRECTORY, 'tools/operations-no-code-generation-fixture.ts');

// The child process starts Node and compiles TypeScript.
const CHILD_PROCESS_TIMEOUT = 60_000;

describe('the entry @golemui/apps/operations without runtime code generation', () => {
  it(
    'applies every operation in a process that forbids code generation and has no DOM',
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
      const document = newDocument();
      // The child process gives the same results as a process that allows code generation.
      expect(JSON.parse(child.stdout)).toEqual({
        codeGenerationBlocked: true,
        globalNamesOfBrowser: [],
        counts: applyAtEveryPlace(
          document,
          (batch) => applyOperations(document, batch, OPTIONS),
          () => undefined,
        ),
      });
    },
    CHILD_PROCESS_TIMEOUT,
  );
});
