import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

type PackageManifest = {
  exports: { [entry: string]: unknown };
  files: string[];
};

const CATALOG_DIRECTORY = 'lib/catalog';

/** The modules of the entry, from its first one to the last one that it loads. */
const MODULES = [
  'gui-catalog-texts.ts',
  'gui-example-app.ts',
  'gui-minor-props.ts',
  'gui-validator-texts.ts',
];

function readSource(path: string): string {
  return readFileSync(join(__dirname, path), 'utf-8');
}

/** Every `import` statement of a source text, also one that covers several lines. */
function importStatements(source: string): string[] {
  return source.match(/^import\b[^;]*;/gm) ?? [];
}

describe('the entry @golemui/gui-shared/catalog-texts', () => {
  const manifest: PackageManifest = JSON.parse(readSource('../package.json'));

  it('exports exactly the texts of the gui widgets', async () => {
    const entry = await import('./catalog-texts');

    expect(Object.keys(entry)).toEqual(['guiCatalogTexts']);
  });

  it('is an entry of the package for `import` and for `require`, with its types', () => {
    expect(manifest.exports['./catalog-texts']).toEqual({
      types: './catalog-texts.d.ts',
      import: './catalog-texts.js',
      require: './catalog-texts.umd.cjs',
    });
    expect(manifest.files).toEqual(
      expect.arrayContaining(['catalog-texts.d.ts', 'catalog-texts.js', 'catalog-texts.umd.cjs']),
    );
  });

  it('has a source that is only a new export', () => {
    const source = readSource('catalog-texts.ts');

    expect(importStatements(source)).toEqual([]);
    expect(source.match(/^export\b[^;]*;/gm)).toEqual([
      "export { guiCatalogTexts } from './lib/catalog/gui-catalog-texts.js';",
    ]);
  });

  // The texts are data. So a server, a test and a tool can load them with no framework, no DOM and
  // no runtime of an app. TypeScript finds a relative module only by its full name with `.js` when
  // the module resolution is `node16` or `nodenext`.
  it('loads only the modules of the texts, and names each of them with the suffix .js', () => {
    const imports = MODULES.flatMap((name) =>
      importStatements(readSource(join(CATALOG_DIRECTORY, name))),
    );
    const loaded = imports.filter((statement) => !statement.startsWith('import type '));

    expect(loaded.map((statement) => /from '([^']*)'/.exec(statement)?.[1])).toEqual([
      './gui-example-app.js',
      './gui-minor-props.js',
      './gui-validator-texts.js',
    ]);
  });
});
