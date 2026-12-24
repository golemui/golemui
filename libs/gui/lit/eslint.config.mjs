import baseConfig from '../../../eslint.config.mjs';
import relativeImportExtensions from '../../../tools/eslint/relative-import-extensions.mjs';

export default [
  ...baseConfig,
  ...relativeImportExtensions,
  {
    files: ['**/*.json'],
    rules: {
      '@nx/dependency-checks': [
        'error',
        {
          ignoredFiles: ['{projectRoot}/eslint.config.{js,cjs,mjs,ts,cts,mts}'],
          ignoredDependencies: [
            '@nx/vite',
            'vite',
            'vite-plugin-dts',
            '@nx/dependency-checks',
            'cypress',
            'cypress-ct-lit',
            '@golemui/ui-testing',
            // `@golemui/gui-shared/runtime` needs it, and there it is an optional peer dependency.
            '@golemui/apps',
          ],
        },
      ],
    },
    languageOptions: {
      parser: await import('jsonc-eslint-parser'),
    },
  },
];
