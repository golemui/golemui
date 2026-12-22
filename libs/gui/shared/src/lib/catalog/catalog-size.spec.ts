import { join } from 'node:path';
import { gzipSync } from 'node:zlib';
import { build } from 'esbuild';
import { describe, expect, it } from 'vitest';

const LIBRARY_DIRECTORY = join(__dirname, '../../..');

// The most bytes that a browser downloads for the entry: minified, with gzip. The limit leaves
// space for more widget types, about 50 bytes for each one. A change that goes over it makes the
// entry smaller, or raises the limit and gives the reason in its pull request.
const GZIP_LIMIT = 5 * 1024;

describe('the size of the entry @golemui/gui-shared/catalog in a browser', () => {
  it('is not larger than its limit', async () => {
    const result = await build({
      entryPoints: [join(LIBRARY_DIRECTORY, 'src/catalog.ts')],
      bundle: true,
      minify: true,
      // The build fails for an import of a Node module, because nothing is external.
      platform: 'browser',
      format: 'esm',
      target: 'es2022',
      tsconfig: join(LIBRARY_DIRECTORY, 'tsconfig.lib.json'),
      write: false,
      logLevel: 'silent',
    });
    const [bundle] = result.outputFiles;
    const gzipBytes = gzipSync(bundle.contents).byteLength;
    const size = `@golemui/gui-shared/catalog: ${bundle.contents.byteLength} bytes minified, ${gzipBytes} bytes with gzip, limit ${GZIP_LIMIT}`;
    console.info(size);

    expect(gzipBytes, size).toBeLessThanOrEqual(GZIP_LIMIT);
  });
});
