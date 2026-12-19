import baseConfig from '../../eslint.config.mjs';
import relativeImportExtensions from '../../tools/eslint/relative-import-extensions.mjs';

export default [
  ...baseConfig,
  ...relativeImportExtensions,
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
          // `subscript` is bundled into the build output, so it is not a runtime dependency
          ignoredDependencies: ['vitest', 'subscript'],
        },
      ],
    },
    languageOptions: {
      parser: await import('jsonc-eslint-parser'),
    },
  },
];
