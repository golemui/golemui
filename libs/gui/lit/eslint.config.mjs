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
          ],
        },
      ],
    },
    languageOptions: {
      parser: await import('jsonc-eslint-parser'),
    },
  },
];
