/// <reference types='vitest' />
import { defineConfig } from 'vite';
import vue from '@vitejs/plugin-vue';
import dts from 'vite-plugin-dts';
import { join } from 'path';
import { nxViteTsPaths } from '@nx/vite/plugins/nx-tsconfig-paths.plugin';
import { nxCopyAssetsPlugin } from '@nx/vite/plugins/nx-copy-assets.plugin';
import { compileStyles } from '../../../tools/vite/compile-styles';

export default defineConfig(() => ({
  root: __dirname,
  cacheDir: '../../../node_modules/.vite/libs/gui/vue',
  plugins: [
    vue({
      template: {
        compilerOptions: {
          isCustomElement: (tag: string) => tag.startsWith('gui-'),
        },
      },
    }),
    nxViteTsPaths(),
    nxCopyAssetsPlugin(['*.md']),
    dts({
      entryRoot: 'src',
      tsconfigPath: join(__dirname, 'tsconfig.lib.json'),
      pathsToAliases: false,
      // The declaration file of `Name.vue` is `Name.vue.d.ts`. A host with nodenext module
      // resolution finds it only through the path `Name.vue.js`.
      beforeWriteFile: (filePath, content) => ({
        filePath,
        content: content.replace(/(['"]\.{1,2}\/[^'"]*\.vue)(['"])/g, '$1.js$2'),
      }),
    }),
    compileStyles(__dirname, { '../shared/src/styles/styles.scss': 'styles.css' }),
  ],
  build: {
    outDir: '../../../dist/libs/gui/vue',
    emptyOutDir: true,
    reportCompressedSize: true,
    lib: {
      entry: 'src/index.ts',
      formats: ['es'],
      fileName: (_format, entryName) => `${entryName}.js`,
    },
    rollupOptions: {
      external: [
        'vue',
        '@golemui/core',
        '@golemui/vue',
        '@golemui/gui-components',
        '@golemui/gui-shared',
        '@golemui/gui-validators',
        /^@golemui\/apps($|\/)/,
        /^@golemui\/gui-components\/.+/,
        /^@golemui\/gui-shared\/.+/,
      ],
    },
  },
  test: {
    name: 'gui-vue',
    watch: false,
    passWithNoTests: true,
    globals: true,
    environment: 'node',
    include: ['src/**/*.{test,spec}.{js,mjs,cjs,ts,mts,cts}'],
    reporters: ['default'],
    coverage: {
      reportsDirectory: '../../../coverage/libs/gui/vue',
      provider: 'v8' as const,
    },
  },
}));
