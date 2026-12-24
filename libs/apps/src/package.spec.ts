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

  it('asks for rxjs only from a host that uses the entry `./runtime`', () => {
    const manifest: Record<string, unknown> = JSON.parse(
      readFileSync(join(LIBRARY_DIRECTORY, 'package.json'), 'utf8'),
    );

    expect(manifest['peerDependencies']).toEqual({ '@golemui/core': '*', rxjs: '^7.8.0' });
    expect(manifest['peerDependenciesMeta']).toEqual({ rxjs: { optional: true } });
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
