import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

type PackageManifest = { peerDependencies: { [name: string]: string } };

function readManifest(path: string): PackageManifest {
  return JSON.parse(readFileSync(join(__dirname, path), 'utf-8'));
}

describe('the package.json of gui-react', () => {
  // The React components of gui-components import @lit/react, and lint does not compare this range.
  it('has the peer @lit/react in the range of @golemui/gui-components', () => {
    const componentsRange = readManifest('../../components/package.json').peerDependencies[
      '@lit/react'
    ];

    expect(componentsRange).toBeDefined();
    expect(readManifest('../package.json').peerDependencies['@lit/react']).toBe(componentsRange);
  });
});
