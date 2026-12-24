import baseConfig from '../../../eslint.config.mjs';
import relativeImportExtensions from '../../../tools/eslint/relative-import-extensions.mjs';

export default [
  ...baseConfig,
  ...relativeImportExtensions,
  {
    // Built by the nx target generate-validators, not hand-written.
    ignores: ['**/schemas/generated/**/*.js'],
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
            // Repository-only generator scripts, not part of the published package.
            '{projectRoot}/tools/**',
          ],
          // The build includes the source of @golemui/core, which imports ts.data.json.
          ignoredDependencies: ['vitest', 'ts.data.json'],
        },
      ],
    },
    languageOptions: {
      parser: await import('jsonc-eslint-parser'),
    },
  },
];
