import baseConfig from '../../eslint.config.mjs';
import relativeImportExtensions from '../../tools/eslint/relative-import-extensions.mjs';

const BROWSER_GLOBALS = [
  'window',
  'self',
  'document',
  'history',
  'location',
  'localStorage',
  'sessionStorage',
];
const BROWSER_MESSAGE =
  'The runtime also runs on a server. Only `routes/history-router.ts` reads the address of a browser.';

export default [
  ...baseConfig,
  ...relativeImportExtensions,
  {
    // The compiler does not find these globals, because the types of the DOM are on in this folder.
    files: ['**/src/runtime.ts', '**/src/lib/runtime/**/*.ts'],
    ignores: ['**/src/lib/runtime/routes/history-router.ts'],
    rules: {
      'no-restricted-globals': [
        'error',
        ...BROWSER_GLOBALS.map((name) => ({ name, message: BROWSER_MESSAGE })),
      ],
      'no-restricted-properties': [
        'error',
        ...BROWSER_GLOBALS.map((property) => ({
          object: 'globalThis',
          property,
          message: BROWSER_MESSAGE,
        })),
      ],
    },
  },
  {
    files: ['**/*.json'],
    rules: {
      '@nx/dependency-checks': [
        'error',
        {
          ignoredFiles: [
            '{projectRoot}/eslint.config.{js,cjs,mjs,ts,cts,mts}',
            '{projectRoot}/vite.config.{js,ts,mjs,mts}',
          ],
        },
      ],
    },
    languageOptions: {
      parser: await import('jsonc-eslint-parser'),
    },
  },
];
