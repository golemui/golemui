import { readFileSync } from 'node:fs';
import { join, posix } from 'node:path';
import { gzipSync } from 'node:zlib';
import { build } from 'esbuild';
import { describe, expect, it } from 'vitest';

const LIBRARY_DIRECTORY = join(__dirname, '..');

// The most bytes of each entry in a browser: bundled from source, minified, with gzip. The keys are
// the keys of `exports` in `package.json`. Each limit leaves space above the size of the entry for
// small changes. A change that goes over it must make the entry smaller, or raise the limit and
// give the reason in its pull request.
const ENTRY_LIMITS: Record<string, number> = {
  '.': 8 * 1024,
  './validator': 52 * 1024,
  './operations': 61 * 1024,
  './runtime': 112 * 1024,
};

/** The keys of `exports` in `package.json` that hold code. The other entries are JSON files. */
function codeEntries(): string[] {
  const manifest: { exports: Record<string, unknown> } = JSON.parse(
    readFileSync(join(LIBRARY_DIRECTORY, 'package.json'), 'utf8'),
  );
  return Object.keys(manifest.exports).filter((entry) => !entry.endsWith('.json'));
}

/** Bundles an entry with everything that it imports, as the build of a web page does. */
async function sizeInBrowser(entry: string): Promise<{ minifiedBytes: number; gzipBytes: number }> {
  // The source file has the name of the entry: `./validator` is `src/validator.ts`.
  const sourceFile = entry === '.' ? 'index.ts' : `${entry}.ts`;
  const result = await build({
    entryPoints: [join(LIBRARY_DIRECTORY, 'src', sourceFile)],
    bundle: true,
    minify: true,
    // An import of a module such as `node:fs` fails the build, because nothing is external.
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
  it('has a limit for each entry with code', () => {
    expect(Object.keys(ENTRY_LIMITS).sort()).toEqual(codeEntries().sort());
  });

  const entries = Object.entries(ENTRY_LIMITS).map(([entry, limit]) => ({
    name: posix.join('@golemui/apps', entry),
    entry,
    limit,
  }));

  it.each(entries)('$name is not larger than its limit', async ({ name, entry, limit }) => {
    const { minifiedBytes, gzipBytes } = await sizeInBrowser(entry);
    const size = `${name}: ${minifiedBytes} bytes minified, ${gzipBytes} bytes with gzip, limit ${limit}`;
    console.info(size);

    expect(gzipBytes, size).toBeLessThanOrEqual(limit);
  });
});
