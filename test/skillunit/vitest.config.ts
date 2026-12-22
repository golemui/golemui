import { join } from 'node:path';
import { nxViteTsPaths } from '@nx/vite/plugins/nx-tsconfig-paths.plugin';
import react from '@vitejs/plugin-react';
import vue from '@vitejs/plugin-vue';
import { defineConfig } from 'vite';

export default defineConfig(() => ({
  root: __dirname,
  cacheDir: '../../node_modules/.vite/test/skillunit',
  resolve: {
    alias: {
      '@golemui/skill-concepts': join(__dirname, '../../skills/golemui/references/concepts'),
    },
  },
  plugins: [
    react(),
    // The Vue form component is a single-file component; its template places `gui-*` elements.
    vue({ template: { compilerOptions: { isCustomElement: (tag) => tag.startsWith('gui-') } } }),
    nxViteTsPaths(),
  ],
  test: {
    name: 'skillunit',
    watch: false,
    includeTaskLocation: true,
    environment: 'node',
    include: ['./**/*.spec.ts'],
    reporters: ['default'],
  },
}));
