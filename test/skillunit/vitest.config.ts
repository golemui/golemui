import { nxViteTsPaths } from '@nx/vite/plugins/nx-tsconfig-paths.plugin';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig(() => ({
  root: __dirname,
  cacheDir: '../../node_modules/.vite/test/skillunit',
  plugins: [react(), nxViteTsPaths()],
  test: {
    name: 'skillunit',
    watch: false,
    includeTaskLocation: true,
    environment: 'node',
    include: ['./**/*.spec.ts'],
    reporters: ['default'],
  },
}));
