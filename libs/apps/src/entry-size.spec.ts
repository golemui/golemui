import { readFileSync } from 'node:fs';
import { join, posix } from 'node:path';
import { gzipSync } from 'node:zlib';
import { build, type BuildOptions, type Plugin } from 'esbuild';
import { describe, expect, it } from 'vitest';

const LIBRARY_DIRECTORY = join(__dirname, '..');

// The most bytes of each entry in a browser: bundled from source, minified, with gzip. The keys are
// the keys of `exports` in `package.json`. Each limit leaves space above the size of the entry for
// small changes. A change that goes over it must make the entry smaller, or raise the limit and
// give the reason in its pull request.
const ENTRY_LIMITS: Record<string, number> = {
  '.': 8 * 1024,
  // The validator has about 53,100 bytes, and the operations with the validator have about 63,600.
  // The checks of the requests and of their answers are 2,900 of them. A limit leaves about 5
  // percent.
  './validator': 55 * 1024,
  './operations': 65 * 1024,
  // About 30,300 bytes. 7,500 of them are the words of the rules, and about 12,000 are the code of
  // the validator and of the decoder that reads the options and the examples. A page that uses only
  // the two small functions of the entry gets neither of the two, and another test has the limit
  // for it.
  './agent': 31 * 1024,
  // The complete runtime has the validator, the form engine and the changes of a running document.
  // It has about 152,000 bytes, and the limit leaves 5 percent above the size with all of its parts.
  './runtime': 156 * 1024,
  // About 23,600 bytes. 2,700 of them come with the main entry of `@golemui/core`, which has the
  // text direction of a language. A page loads that entry with its form component in any case.
  './internals': 24 * 1024,
};

/** The keys of `exports` in `package.json` that hold code. The other entries are JSON files. */
function codeEntries(): string[] {
  const manifest: { exports: Record<string, unknown> } = JSON.parse(
    readFileSync(join(LIBRARY_DIRECTORY, 'package.json'), 'utf8'),
  );
  return Object.keys(manifest.exports).filter((entry) => !entry.endsWith('.json'));
}

/** The source file of an entry has the name of the entry: `./validator` is `src/validator.ts`. */
function sourceFileOf(entry: string): string {
  return join(LIBRARY_DIRECTORY, 'src', entry === '.' ? 'index.ts' : `${entry}.ts`);
}

/** Bundles code with everything that it imports, as the build of a web page does. */
async function bundleForBrowser(code: Pick<BuildOptions, 'entryPoints' | 'stdin' | 'plugins'>) {
  const result = await build({
    ...code,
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
  return result.outputFiles[0];
}

async function sizeInBrowser(entry: string): Promise<{ minifiedBytes: number; gzipBytes: number }> {
  const bundle = await bundleForBrowser({ entryPoints: [sourceFileOf(entry)] });
  return {
    minifiedBytes: bundle.contents.byteLength,
    gzipBytes: gzipSync(bundle.contents).byteLength,
  };
}

describe('the size of the entries of @golemui/apps in a browser', () => {
  it('has a limit for each entry with code', () => {
    expect(Object.keys(ENTRY_LIMITS).sort()).toEqual(codeEntries().sort());
  });

  // A package that exports the names of an entry again imports the entry in each page. The key
  // `sideEffects` of `package.json` lets the bundler drop the code when the page uses no name.
  it('leaves no code of an entry in a page that uses no name of it', async () => {
    const imports = codeEntries().map((entry) => `import ${JSON.stringify(sourceFileOf(entry))};`);

    const bundle = await bundleForBrowser({
      stdin: { contents: imports.join('\n'), resolveDir: LIBRARY_DIRECTORY },
    });

    expect(bundle.text.slice(0, 200)).toBe('');
  });

  // An app that shows its issues to a model in a browser needs no text about the format.
  it('leaves the text about the format out of a page that uses the other functions', async () => {
    const source = JSON.stringify(sourceFileOf('./agent'));
    const bundle = await bundleForBrowser({
      stdin: {
        contents: `export { describeData, describeIssues } from ${source};`,
        resolveDir: LIBRARY_DIRECTORY,
      },
    });

    expect(gzipSync(bundle.contents).byteLength).toBeLessThanOrEqual(5 * 1024);
  });

  // The published entry is one file. A bundler then keeps each constant that a function call makes.
  it('leaves the rules out of such a page also when the entry is one file', async () => {
    const entry = await bundleForBrowser({ entryPoints: [sourceFileOf('./agent')] });
    const oneFile: Plugin = {
      name: 'one-file',
      setup({ onResolve, onLoad }) {
        onResolve({ filter: /^agent$/ }, ({ path }) => ({ path, namespace: 'one-file' }));
        onLoad({ filter: /./, namespace: 'one-file' }, () => ({ contents: entry.text }));
      },
    };
    const page = await bundleForBrowser({
      stdin: { contents: "export { describeData, describeIssues } from 'agent';" },
      plugins: [oneFile],
    });
    const sentence = 'You never write the complete document.';

    expect(entry.text).toContain(sentence);
    expect(page.text).toContain('describeIssues');
    expect(page.text).not.toContain(sentence);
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
