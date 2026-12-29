import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const LIBRARY_DIRECTORY = join(__dirname, '..');
const SOURCE_DIRECTORY = __dirname;

/** The paths below `src` of the source files that the build turns into declaration files. */
function sourceFilePaths(): string[] {
  return readdirSync(SOURCE_DIRECTORY, { recursive: true, encoding: 'utf8' })
    .filter((path) => path.endsWith('.ts') && !path.endsWith('.spec.ts'))
    .sort();
}

/** The module paths that start with `./` or `../` in the imports and exports of a file. */
function relativeModulePaths(text: string): string[] {
  const modulePathPattern = /\bfrom\s+'(\.{1,2}\/[^']*)'/g;
  return Array.from(text.matchAll(modulePathPattern), (match) => match[1]);
}

describe('the package files of @golemui/apps', () => {
  it('names one ES module file as the entry, for import and for require', () => {
    const manifest: { exports: Record<string, unknown> } = JSON.parse(
      readFileSync(join(LIBRARY_DIRECTORY, 'package.json'), 'utf8'),
    );

    expect(manifest.exports['.']).toEqual({
      types: './index.d.ts',
      import: './index.js',
      default: './index.js',
    });
  });

  it('names one ES module file as the entry `./validator`, for import and for require', () => {
    const manifest: { exports: Record<string, unknown>; files: string[] } = JSON.parse(
      readFileSync(join(LIBRARY_DIRECTORY, 'package.json'), 'utf8'),
    );

    expect(manifest.exports['./validator']).toEqual({
      types: './validator.d.ts',
      import: './validator.js',
      default: './validator.js',
    });
    expect(manifest.files).toEqual(expect.arrayContaining(['validator.d.ts', 'validator.js']));
  });

  it('names one ES module file as the entry `./operations`, for import and for require', () => {
    const manifest: { exports: Record<string, unknown>; files: string[] } = JSON.parse(
      readFileSync(join(LIBRARY_DIRECTORY, 'package.json'), 'utf8'),
    );

    expect(manifest.exports['./operations']).toEqual({
      types: './operations.d.ts',
      import: './operations.js',
      default: './operations.js',
    });
    expect(manifest.files).toEqual(expect.arrayContaining(['operations.d.ts', 'operations.js']));
  });

  it('names one ES module file as the entry `./runtime`, for import and for require', () => {
    const manifest: { exports: Record<string, unknown>; files: string[] } = JSON.parse(
      readFileSync(join(LIBRARY_DIRECTORY, 'package.json'), 'utf8'),
    );

    expect(manifest.exports['./runtime']).toEqual({
      types: './runtime.d.ts',
      import: './runtime.js',
      default: './runtime.js',
    });
    expect(manifest.files).toEqual(expect.arrayContaining(['runtime.d.ts', 'runtime.js']));
  });

  it('names one ES module file as the entry `./agent`, for import and for require', () => {
    const manifest: { exports: Record<string, unknown>; files: string[] } = JSON.parse(
      readFileSync(join(LIBRARY_DIRECTORY, 'package.json'), 'utf8'),
    );

    expect(manifest.exports['./agent']).toEqual({
      types: './agent.d.ts',
      import: './agent.js',
      default: './agent.js',
    });
    expect(manifest.files).toEqual(expect.arrayContaining(['agent.d.ts', 'agent.js']));
  });

  it('asks for rxjs only from a host that uses the entry `./runtime`', () => {
    const manifest: Record<string, unknown> = JSON.parse(
      readFileSync(join(LIBRARY_DIRECTORY, 'package.json'), 'utf8'),
    );

    expect(manifest['peerDependencies']).toEqual({ '@golemui/core': '*', rxjs: '^7.8.0' });
    expect(manifest['peerDependenciesMeta']).toEqual({ rxjs: { optional: true } });
  });

  it('names one ES module file as the entry `./internals`, for import and for require', () => {
    const manifest: { exports: Record<string, unknown>; files: string[] } = JSON.parse(
      readFileSync(join(LIBRARY_DIRECTORY, 'package.json'), 'utf8'),
    );

    expect(manifest.exports['./internals']).toEqual({
      types: './internals.d.ts',
      import: './internals.js',
      default: './internals.js',
    });
    expect(manifest.files).toEqual(expect.arrayContaining(['internals.d.ts', 'internals.js']));
  });

  it('gives each JSON Schema file as a raw file below `schemas`', () => {
    const manifest: { exports: Record<string, unknown>; files: string[] } = JSON.parse(
      readFileSync(join(LIBRARY_DIRECTORY, 'package.json'), 'utf8'),
    );

    expect(manifest.exports['./schemas/*.schema.json']).toBe('./schemas/*.schema.json');
    expect(manifest.files).toContain('schemas');
  });

  it('writes the `.js` extension in each relative import of a source file', () => {
    // The declaration files keep these paths. A host with node16 module resolution resolves a
    // relative import of an ES module only with its extension.
    const modulePaths = sourceFilePaths().flatMap((file) =>
      relativeModulePaths(readFileSync(join(SOURCE_DIRECTORY, file), 'utf8')).map(
        (modulePath) => `${file}: ${modulePath}`,
      ),
    );

    expect(modulePaths.length).toBeGreaterThan(0);
    expect(modulePaths.filter((modulePath) => !modulePath.endsWith('.js'))).toEqual([]);
  });
});

describe('the code that the component of each framework shares', () => {
  const componentFiles = sourceFilePaths()
    .filter((file) => file === 'internals.ts' || file.startsWith(join('lib', 'component')))
    .filter((file) => !file.endsWith('.spec.utils.ts'))
    .map((file) => ({ file, text: readFileSync(join(SOURCE_DIRECTORY, file), 'utf8') }));

  /** The types of the gui widget set. The spec reads its file, so it has no list to update. */
  function guiWidgetTypes(): string[] {
    const catalogText = readFileSync(
      join(LIBRARY_DIRECTORY, '../gui/shared/src/lib/catalog/gui-catalog.generated.ts'),
      'utf8',
    );
    const entries = catalogText.slice(catalogText.indexOf('export const guiCatalog'));
    return Array.from(entries.matchAll(/^ {2}(\w+): \{/gm), (match) => match[1]);
  }

  it('is found', () => {
    expect(componentFiles.map(({ file }) => file)).toEqual(
      expect.arrayContaining(['internals.ts', join('lib', 'component', 'connect-app-root.ts')]),
    );
  });

  it('has no element and no import of a widget set', () => {
    const found = componentFiles.flatMap(({ file, text }) =>
      Array.from(text.matchAll(/toaster|gui-dialog|@golemui\/gui-[\w-]*/gi), ([match]) => ({
        file,
        match,
      })),
    );

    expect(found).toEqual([]);
  });

  it('has no text that is a type of a gui widget', () => {
    // Core itself reserves these two types, for each widget set.
    const coreTypes = ['grid', 'repeater'];
    const types = guiWidgetTypes();
    expect(types).toEqual(expect.arrayContaining([...coreTypes, 'textinput', 'button', 'menu']));

    const guiTypes = new Set(types.filter((type) => !coreTypes.includes(type)));
    const found = componentFiles.flatMap(({ file, text }) =>
      Array.from(text.matchAll(/(['"])([\w-]+)\1/g), ([, , quoted]) => quoted)
        .filter((quoted) => guiTypes.has(quoted))
        .map((type) => ({ file, type })),
    );

    expect(found).toEqual([]);
  });
});
