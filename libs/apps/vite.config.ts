import { nxCopyAssetsPlugin } from '@nx/vite/plugins/nx-copy-assets.plugin';
import { nxViteTsPaths } from '@nx/vite/plugins/nx-tsconfig-paths.plugin';
import { join } from 'path';
import { defineConfig } from 'vite';
import dts from 'vite-plugin-dts';

export default defineConfig(() => ({
  root: __dirname,
  cacheDir: '../../node_modules/.vite/libs/apps',
  plugins: [
    nxViteTsPaths(),
    nxCopyAssetsPlugin([
      '*.md',
      { input: 'src/schemas', glob: '*.schema.json', output: 'schemas' },
    ]),
    dts({
      entryRoot: 'src',
      // The plugin reads every entry in one run, and the entry `./runtime` needs the DOM types.
      tsconfigPath: join(__dirname, 'tsconfig.runtime.json'),
      pathsToAliases: false,
    }),
  ],
  build: {
    outDir: '../../dist/libs/apps',
    emptyOutDir: true,
    reportCompressedSize: true,
    lib: {
      // One key per package entry. Each key writes `<key>.js`. The declaration file of an entry
      // has the path of its source below `src`.
      entry: {
        index: 'src/index.ts',
        validator: 'src/validator.ts',
        operations: 'src/operations.ts',
        runtime: 'src/runtime.ts',
        agent: 'src/agent.ts',
        internals: 'src/internals.ts',
      },
      // ES modules only. The condition `default` of the entry lets `require()` load it on a Node
      // version that can require an ES module.
      formats: ['es'],
      fileName: (_format, entryName) => `${entryName}.js`,
    },
    rollupOptions: {
      // The package imports core and does not hold a copy of it. The form engine and the runtime
      // must share one copy of rxjs, so it is external too.
      external: ['@golemui/core', /^@golemui\/core\/.+/, /^rxjs($|\/)/],
    },
  },
  test: {
    name: 'apps',
    watch: false,
    globals: true,
    environment: 'node',
    include: ['src/**/*.{test,spec}.{js,mjs,cjs,ts,mts,cts,jsx,tsx}'],
    // Runs `tsc --noEmit` over the specs that check types. esbuild removes the types, so without
    // this check these specs assert nothing about them. Its own tsconfig limits the checked program
    // to these specs and the files that they import.
    typecheck: {
      enabled: true,
      include: ['src/**/*.types.spec.ts'],
      tsconfig: 'tsconfig.public-types.json',
    },
    reporters: ['default'],
    coverage: {
      reportsDirectory: '../../coverage/libs/apps',
      provider: 'v8' as const,
    },
  },
}));
