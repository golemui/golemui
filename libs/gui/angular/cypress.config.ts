import { nxComponentTestingPreset } from '@nx/angular/plugins/component-testing';
import { defineConfig } from 'cypress';
import type { Server } from 'node:http';
import { fileURLToPath } from 'node:url';
import { keepIdleConnections } from '../../../tools/vite/keep-idle-connections';

const configFilename = fileURLToPath(import.meta.url);
const preset = nxComponentTestingPreset(configFilename);

export default defineConfig({
  component: {
    ...preset,
    devServer: {
      ...preset.devServer,
      // The library sources import `./name.js`, and the file is `name.ts`. The preset does not
      // read the webpack file of the playground.
      webpackConfig: {
        resolve: { extensionAlias: { '.js': ['.ts', '.js'] } },
        devServer: {
          onListening: ({ server }: { server: Server }) => keepIdleConnections(server),
        },
      },
    },
    specPattern: ['cypress/test/**/*.cy.ts'],
    justInTimeCompile: false,
    numTestsKeptInMemory: 0,
    video: false,
    // Docker containers (which GitHub Actions runners use) often have a very
    // small /dev/shm (shared memory) partition, usually only 64MB.
    // Chrome uses this space for its rendering process. When it runs out, Chrome crashes instantly.
    setupNodeEvents(on, config) {
      on('before:browser:launch', (browser, launchOptions) => {
        if (browser.family === 'chromium' && browser.name !== 'electron') {
          launchOptions.args.push('--disable-dev-shm-usage');
          launchOptions.args.push('--disable-gpu');
        }
        return launchOptions;
      });
      return config;
    },
  },
});
