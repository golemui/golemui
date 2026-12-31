/// <reference types='vitest' />
import { defineConfig } from 'vite';
import vue from '@vitejs/plugin-vue';
import dts from 'vite-plugin-dts';
import { join } from 'path';
import { nxViteTsPaths } from '@nx/vite/plugins/nx-tsconfig-paths.plugin';
import { nxCopyAssetsPlugin } from '@nx/vite/plugins/nx-copy-assets.plugin';

export default defineConfig(() => ({
  root: __dirname,
  cacheDir: '../../node_modules/.vite/libs/vue',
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
  ],
  build: {
    outDir: '../../dist/libs/vue',
    emptyOutDir: true,
    reportCompressedSize: true,
    lib: {
      entry: 'src/index.ts',
      name: 'vue',
      fileName: 'index',
    },
    rollupOptions: {
      external: ['vue', /^@golemui\/apps($|\/)/, '@golemui/core', /^@golemui\/core\/.+/],
      // Set explicitly so the UMD global names do not follow the local import identifiers.
      output: {
        globals: {
          vue: 'vue',
          '@golemui/apps/internals': 'appsInternals',
          '@golemui/core': 'core',
          '@golemui/core/internals': 'coreInternals',
        },
      },
    },
  },
  test: {
    name: 'vue',
    watch: false,
    passWithNoTests: true,
    globals: true,
    environment: 'node',
    include: ['src/**/*.{test,spec}.{js,mjs,cjs,ts,mts,cts}'],
    typecheck: {
      enabled: true,
      include: ['src/**/*.types.spec.ts'],
      tsconfig: 'tsconfig.public-types.json',
    },
    reporters: ['default'],
    coverage: {
      reportsDirectory: '../../coverage/libs/vue',
      provider: 'v8' as const,
    },
  },
}));
