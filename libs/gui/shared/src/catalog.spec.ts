import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

type PackageManifest = {
  exports: { [entry: string]: unknown };
  files: string[];
  dependencies?: { [name: string]: string };
  peerDependencies: { [name: string]: string };
  peerDependenciesMeta: { [name: string]: { optional: boolean } };
};

function readSource(path: string): string {
  return readFileSync(join(__dirname, path), 'utf-8');
}

/** Every `import` statement of a source text, also one that covers several lines. */
function importStatements(source: string): string[] {
  return source.match(/^import\b[^;]*;/gm) ?? [];
}

describe('the entry @golemui/gui-shared/catalog', () => {
  const manifest: PackageManifest = JSON.parse(readSource('../package.json'));

  it('exports exactly the catalog of the gui widgets', async () => {
    const entry = await import('./catalog');

    expect(Object.keys(entry)).toEqual(['guiCatalog']);
  });

  it('is an entry of the package for `import` and for `require`, with its types', () => {
    expect(manifest.exports['./catalog']).toEqual({
      types: './catalog.d.ts',
      import: './catalog.js',
      require: './catalog.umd.cjs',
    });
    expect(manifest.files).toEqual(
      expect.arrayContaining(['catalog.d.ts', 'catalog.js', 'catalog.umd.cjs']),
    );
  });

  // Only the types of this entry need @golemui/apps. As a dependency with the peer @golemui/core, it
  // makes npm refuse the upgrade of an app that names only the package of its framework.
  it('has @golemui/apps as an optional peer, because its types name the catalog type', () => {
    expect(manifest.peerDependencies['@golemui/apps']).toBe('*');
    expect(manifest.peerDependenciesMeta['@golemui/apps']).toEqual({ optional: true });
    expect(manifest.dependencies).toBeUndefined();
  });

  it('is only a new export of the generated module', () => {
    const entrySource = readSource('catalog.ts');

    expect(importStatements(entrySource)).toEqual([]);
    expect(entrySource.match(/^export\b[^;]*;/gm)).toEqual([
      "export { guiCatalog } from './lib/catalog/gui-catalog.generated.js';",
    ]);
  });

  // The declaration files keep these names. TypeScript with the module resolution `node16` or
  // `nodenext` finds a relative module only by its full file name.
  it('names each relative module with the suffix .js', () => {
    const statements = [
      ...(readSource('catalog.ts').match(/^export\b[^;]*;/gm) ?? []),
      ...importStatements(readSource('lib/catalog/gui-catalog.generated.ts')),
    ];
    const relativeModules = statements.flatMap((statement) => {
      const moduleName = /from '(\.[^']*)'/.exec(statement)?.[1];
      return moduleName === undefined ? [] : [moduleName];
    });

    expect(relativeModules).toEqual(['./lib/catalog/gui-catalog.generated.js', '../widgets.js']);
  });

  it('loads no other module, because the generated module imports only types', () => {
    const imports = importStatements(readSource('lib/catalog/gui-catalog.generated.ts'));

    expect(imports.length).toBeGreaterThan(0);
    for (const statement of imports) {
      expect(statement).toMatch(/^import type /);
    }
  });
});
