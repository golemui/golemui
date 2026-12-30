import { join } from 'node:path';
import { gzipSync } from 'node:zlib';
import { build } from 'esbuild';
import { describe, expect, it } from 'vitest';

const LIBRARY_DIRECTORY = join(__dirname, '../../..');

// The most bytes of the entry in a browser: bundled from source, minified, with gzip. The limit
// leaves space for more widget types, about 50 bytes for each one. A change that goes over it must
// make the entry smaller, or raise the limit and give the reason in its pull request.
const GZIP_LIMIT = 5 * 1024;

/** Bundles the entry as an app does. */
function bundleCatalog() {
  return build({
    entryPoints: [join(LIBRARY_DIRECTORY, 'src/catalog.ts')],
    bundle: true,
    minify: true,
    // An import of a module such as `node:fs` fails the build, because nothing is external.
    platform: 'browser',
    format: 'esm',
    target: 'es2022',
    tsconfig: join(LIBRARY_DIRECTORY, 'tsconfig.lib.json'),
    absWorkingDir: LIBRARY_DIRECTORY,
    metafile: true,
    write: false,
    logLevel: 'silent',
  });
}

describe('the size of the entry @golemui/gui-shared/catalog in a browser', () => {
  it('is not larger than its limit', async () => {
    const result = await bundleCatalog();
    const [bundle] = result.outputFiles;
    const gzipBytes = gzipSync(bundle.contents).byteLength;
    const size = `@golemui/gui-shared/catalog: ${bundle.contents.byteLength} bytes minified, ${gzipBytes} bytes with gzip, limit ${GZIP_LIMIT}`;
    console.info(size);

    expect(gzipBytes, size).toBeLessThanOrEqual(GZIP_LIMIT);
  });

  // The texts for a language model are larger than the catalog, and a browser does not need them.
  it('has no module except the catalog', async () => {
    const { metafile } = await bundleCatalog();

    expect(Object.keys(metafile.inputs).sort()).toEqual([
      'src/catalog.ts',
      'src/lib/catalog/gui-catalog.generated.ts',
    ]);
  });
});
