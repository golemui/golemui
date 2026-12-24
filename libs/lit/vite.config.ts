import { nxCopyAssetsPlugin } from '@nx/vite/plugins/nx-copy-assets.plugin';
import { nxViteTsPaths } from '@nx/vite/plugins/nx-tsconfig-paths.plugin';
import { defineConfig } from 'vite';
import dts from 'vite-plugin-dts';
import { join } from 'path';

export default defineConfig(() => ({
  root: __dirname,
  cacheDir: '../../node_modules/.vite/libs/lit',
  plugins: [
    nxViteTsPaths(),
    nxCopyAssetsPlugin(['*.md']),
    dts({
      entryRoot: 'src',
      tsconfigPath: join(__dirname, 'tsconfig.lib.json'),
      pathsToAliases: false,
    }),
  ],
  // Configuration for building your library.
  build: {
    outDir: '../../dist/libs/lit',
    emptyOutDir: true,
    reportCompressedSize: true,
    lib: {
      entry: {
        index: 'src/index.ts',
        internals: 'src/internals.ts',
        ssr: 'src/ssr.ts',
      },
      name: 'lit',
      formats: ['es', 'cjs'],
      fileName: (format, entryName) => (format === 'cjs' ? `${entryName}.cjs` : `${entryName}.js`),
    },
    rollupOptions: {
      external: [
        /^@golemui\/apps($|\/)/,
        '@golemui/core',
        /^@golemui\/core\/.+/,
        /^@golemui\/lit-utils($|\/)/,
        'rxjs',
        /^@?lit(-\w+)?($|\/.+)/,
      ],
    },
  },
  test: {
    name: 'lit',
    watch: false,
    passWithNoTests: true,
    globals: true,
    environment: 'node',
    include: ['src/**/*.{test,spec}.{js,mjs,cjs,ts,mts,cts,jsx,tsx}'],
    typecheck: {
      enabled: true,
      include: ['src/**/*.types.spec.ts'],
      tsconfig: 'tsconfig.public-types.json',
    },
    reporters: ['default'],
    coverage: {
      reportsDirectory: '../../coverage/libs/lit',
      provider: 'v8' as const,
    },
  },
}));
