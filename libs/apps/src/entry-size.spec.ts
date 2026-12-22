import { readFileSync } from 'node:fs';
import { join, posix } from 'node:path';
import { gzipSync } from 'node:zlib';
import { build } from 'esbuild';
import { describe, expect, it } from 'vitest';

type EntryLimit = {
  /** The name that a host imports. */
  entry: string;
  /** The source file of the entry, below the folder of the package. */
  sourceFile: string;
  /** The most bytes that a browser downloads for the entry: minified, with gzip. */
  gzipLimit: number;
};

const LIBRARY_DIRECTORY = join(__dirname, '..');

// Each limit leaves space above the size of the entry for small changes. A change that goes over it
// makes the entry smaller, or raises the limit and gives the reason in its pull request.
const ENTRY_LIMITS: EntryLimit[] = [
  { entry: '@golemui/apps', sourceFile: 'src/index.ts', gzipLimit: 8 * 1024 },
  { entry: '@golemui/apps/validator', sourceFile: 'src/validator.ts', gzipLimit: 52 * 1024 },
];

/** The names of the entries of `package.json` that hold code. The other entries are JSON files. */
function codeEntries(): string[] {
  const manifest: { name: string; exports: Record<string, unknown> } = JSON.parse(
    readFileSync(join(LIBRARY_DIRECTORY, 'package.json'), 'utf8'),
  );
  return Object.keys(manifest.exports)
    .filter((path) => !path.endsWith('.json'))
    .map((path) => posix.join(manifest.name, path));
}

/** Bundles a source file with everything that it imports, as the build of a web page does. */
async function sizeInBrowser(
  sourceFile: string,
): Promise<{ minifiedBytes: number; gzipBytes: number }> {
  const result = await build({
    entryPoints: [join(LIBRARY_DIRECTORY, sourceFile)],
    bundle: true,
    minify: true,
    // The build fails for an import of a Node module, because nothing is external.
    platform: 'browser',
    format: 'esm',
    target: 'es2022',
    // Its paths give the source of `@golemui/core`, so the test needs no build.
    tsconfig: join(LIBRARY_DIRECTORY, 'tsconfig.lib.json'),
    write: false,
    logLevel: 'silent',
  });
  const [bundle] = result.outputFiles;
  return {
    minifiedBytes: bundle.contents.byteLength,
    gzipBytes: gzipSync(bundle.contents).byteLength,
  };
}

describe('the size of the entries of @golemui/apps in a browser', () => {
  it('checks each entry with code', () => {
    expect(ENTRY_LIMITS.map((limit) => limit.entry)).toEqual(codeEntries());
  });

  it.each(ENTRY_LIMITS)('$entry is not larger than its limit', async (limit) => {
    const { minifiedBytes, gzipBytes } = await sizeInBrowser(limit.sourceFile);
    const size = `${limit.entry}: ${minifiedBytes} bytes minified, ${gzipBytes} bytes with gzip, limit ${limit.gzipLimit}`;
    console.info(size);

    expect(gzipBytes, size).toBeLessThanOrEqual(limit.gzipLimit);
  });
});
