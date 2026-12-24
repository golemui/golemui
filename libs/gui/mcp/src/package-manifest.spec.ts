import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

type PackageManifest = { dependencies: { [name: string]: string } };

function readManifest(path: string): PackageManifest {
  return JSON.parse(readFileSync(join(__dirname, path), 'utf-8'));
}

describe('the package.json of gui-mcp', () => {
  // The build includes the source of core, and lint does not compare this range.
  it('has ts.data.json in the range of @golemui/core', () => {
    const coreRange = readManifest('../../../core/package.json').dependencies['ts.data.json'];

    expect(coreRange).toBeDefined();
    expect(readManifest('../package.json').dependencies['ts.data.json']).toBe(coreRange);
  });
});
