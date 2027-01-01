import { nxCopyAssetsPlugin } from '@nx/vite/plugins/nx-copy-assets.plugin';
import { nxViteTsPaths } from '@nx/vite/plugins/nx-tsconfig-paths.plugin';
import { defineConfig } from 'vite';
import dts from 'vite-plugin-dts';
import { join } from 'path';
import { compileStyles } from '../../../tools/vite/compile-styles';
import { keepIdleViteConnections } from '../../../tools/vite/keep-idle-connections';
import { importTypesFromLit } from '../../../tools/vite/lit-type-imports';

export default defineConfig(() => ({
  root: __dirname,
  cacheDir: '../../../node_modules/.vite/libs/gui/lit',
  plugins: [
    nxViteTsPaths(),
    nxCopyAssetsPlugin(['*.md']),
    dts({
      entryRoot: 'src',
      tsconfigPath: join(__dirname, 'tsconfig.lib.json'),
      pathsToAliases: false,
      beforeWriteFile: (filePath, content) => ({
        filePath,
        content: importTypesFromLit(content),
      }),
    }),
    compileStyles(__dirname, { '../shared/src/styles/styles.scss': 'styles.css' }),
    keepIdleViteConnections(),
  ],
  // Configuration for building your library.
  build: {
    outDir: '../../../dist/libs/gui/lit',
    emptyOutDir: true,
    reportCompressedSize: true,
    lib: {
      entry: 'src/index.ts',
      formats: ['es'],
      fileName: (_format, entryName) => `${entryName}.js`,
    },
    rollupOptions: {
      external: [
        '@golemui/lit',
        '@golemui/core',
        '@golemui/gui-components',
        '@golemui/gui-shared',
        '@golemui/gui-validators',
        'rxjs',
        /^@?lit(-\w+)?($|\/.+)/,
        /^@golemui\/apps($|\/)/,
        /^@golemui\/lit\/.+/,
        /^@golemui\/gui-components\/.+/,
        /^@golemui\/gui-shared\/.+/,
      ],
    },
  },
  test: {
    name: 'gui-lit',
    watch: false,
    passWithNoTests: true,
    globals: true,
    environment: 'node',
    include: ['src/**/*.{test,spec}.{js,mjs,cjs,ts,mts,cts,jsx,tsx}'],
    reporters: ['default'],
    coverage: {
      reportsDirectory: '../../../coverage/libs/gui/lit',
      provider: 'v8' as const,
    },
  },
}));
