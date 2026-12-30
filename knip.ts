// Knip config `npx knip --dependencies`
import baseTsconfig from './tsconfig.base.json';

const config = {
  entry: [
    // Apps (playgrounds)
    'apps/*/src/main.{ts,tsx}',
    // The components playground: a page entry per HTML page
    'apps/components-playground/src/pages/*.ts',
    'apps/apps-shared/src/index.ts',
    // Nuxt app (file-based entry points, no main.ts)
    'apps/*/nuxt.config.ts',
    'apps/*/app/app.vue',
    'apps/*/app/pages/**/*.vue',
    'apps/*/app/plugins/*.ts',
    // Next.js app (file-based entry points, no main.ts)
    'apps/*/next.config.ts',
    // Not a glob: 'apps/*/src/app/**/*.tsx' would also match react-playground/src/app, which is
    // a normal source directory and not a route tree.
    'apps/nextjs-playground/src/app/**/*.tsx',
    // Astro app (file-based entry points, no main.ts; knip does not parse .astro files, so the
    // modules the pages import are listed as entries too)
    'apps/*/astro.config.mjs',
    'apps/astro-playground/src/forms/*.ts',
    'apps/astro-playground/src/lib/*.ts',
    // Analog app (file-based routes; main.ts is covered by the apps glob above)
    'apps/analog-playground/src/main.server.ts',
    'apps/analog-playground/src/app/pages/**/*.page.ts',
    // TanStack Start app (file-based routes; the Start plugin finds the client, server and
    // router entries by name)
    'apps/tanstack-playground/src/{client,server,router}.{ts,tsx}',
    'apps/tanstack-playground/src/routes/**/*.tsx',
    // Publishable libs (public and cross-package entry points)
    'libs/**/src/index.ts',
    'libs/**/src/internals.ts',
    'libs/gui/shared/src/catalog.ts',
    'libs/gui/shared/src/catalog-texts.ts',
    'libs/gui/shared/src/runtime.ts',
    'libs/apps/src/validator.ts',
    'libs/apps/src/operations.ts',
    'libs/apps/src/runtime.ts',
    'libs/apps/src/agent.ts',
    // MCP server CLI (not exported through index.ts)
    'libs/**/src/cli.ts',
    // Test setup, skill checks and Cypress support files
    '**/src/test-setup.ts',
    'test/**/*.spec.ts',
    'libs/**/cypress/support/**/*.ts',
    'libs/**/cypress/test/**/*.cy.ts',
    // Tooling and scripts
    'tools/**/*.ts',
    // Config files that import dependencies
    '**/vite.config.{ts,mts}',
    '**/vitest.config.{ts,mts}',
    '**/cypress.config.ts',
    '**/eslint.config.{js,mjs,cjs}',
    'vitest.workspace.ts',
  ],
  project: [
    'apps/**/*.{ts,tsx,js,vue,html}',
    'libs/**/*.{ts,tsx,js,vue,html}',
    'test/**/*.ts',
    'tools/**/*.ts',
  ],
  // Knip only learns tsconfig `paths` from the vite configs it finds, scoped to each config's
  // directory. Files without a vite config next to them (the Nuxt app, Cypress support files)
  // need the workspace aliases handed over directly, plus Nuxt's `~` (srcDir) alias.
  paths: {
    ...baseTsconfig.compilerOptions.paths,
    '~/*': ['apps/nuxt-playground/app/*'],
  },
  // Knip does not parse .vue files by default: extract the <script> blocks
  compilers: {
    vue: (text: string) =>
      [...text.matchAll(/<script[^>]*>([\s\S]*?)<\/script>/g)].map((m) => m[1]).join('\n'),
  },
  // Used by Nx executors / Angular CLI / tooling, never imported in source code:
  ignoreDependencies: [
    '@angular-devkit/.*',
    '@angular/build',
    '@angular/cli',
    '@angular/compiler-cli',
    '@angular/language-service',
    '@nx/.*',
    '@schematics/angular',
    '@swc-node/register',
    '@swc/.*',
    'ng-packagr',
    'angular-eslint',
    // referenced in tsconfig.lib.json (plugins), knip cannot detect it
    'ts-lit-plugin',
    // Peer deps loaded by name by nx.configs['flat/react'] in eslint:
    'eslint-plugin-react',
    'eslint-plugin-react-hooks',
    'eslint-plugin-jsx-a11y',
    // Loaded at runtime by the Angular component testing harness (TestBed):
    '@angular/platform-browser-dynamic',
    // Invoked by name by the Vue tooling (typecheck/build), no direct import:
    'vue-tsc',
    // Loaded by name by `astro check` (astro-playground typecheck target), no direct import:
    '@astrojs/check',
    // Dependency of @analogjs/platform, pinned so it cannot drift from the other @analogjs/*
    // packages (the platform declares a caret range on it):
    '@analogjs/vite-plugin-nitro',
    // Peer dependency of angular-eslint (^8.0.0), must live in the root:
    'typescript-eslint',
    'czg',
    'prettier',
    'verdaccio',
    'tslib',
    'zone.js',
    'react18',
    'react18-dom',
  ],
};

export default config;
