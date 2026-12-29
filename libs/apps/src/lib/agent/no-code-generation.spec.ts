import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { newDocument } from '../operations/operations.spec.utils';
import { describeData } from './data-text';
import { describeAppFormat, describePageFormat } from './describe-format';
import { FORMAT_OPTIONS } from './describe-format.spec.utils';
import { describeIssues } from './describe-issues';
import { describeWidgets } from './describe-widgets';
import { issuesOfWrongBatch } from './no-code-generation.spec.utils';

const LIBRARY_DIRECTORY = join(__dirname, '../../..');
const TSX_CLI_PATH = createRequire(__filename).resolve('tsx/cli');
const TSCONFIG_PATH = join(LIBRARY_DIRECTORY, 'tsconfig.json');
const FIXTURE_PATH = join(LIBRARY_DIRECTORY, 'tools/agent-no-code-generation-fixture.ts');

// The child process starts Node and compiles TypeScript.
const CHILD_PROCESS_TIMEOUT = 60_000;

describe('the entry @golemui/apps/agent without runtime code generation', () => {
  it(
    'writes its texts in a process that forbids code generation and has no DOM',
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
      // The child process gives the same texts as a process that allows code generation.
      expect(JSON.parse(child.stdout)).toEqual({
        codeGenerationBlocked: true,
        globalNamesOfBrowser: [],
        issues: describeIssues(issuesOfWrongBatch(), { about: 'batch' }),
        data: describeData(newDocument()),
        appFormat: describeAppFormat({
          ...FORMAT_OPTIONS,
          requests: { a: { args: {}, result: {} } },
        }),
        pageFormat: describePageFormat(FORMAT_OPTIONS),
        widgets: describeWidgets(['month'], FORMAT_OPTIONS),
      });
    },
    CHILD_PROCESS_TIMEOUT,
  );
});
