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
          ignoredFiles: ['{projectRoot}/eslint.config.{js,cjs,mjs,ts,cts,mts}'],
          ignoredDependencies: [
            '@nx/vite',
            'vite',
            'vite-plugin-dts',
            '@nx/dependency-checks',
            // An optional peer for the ssr entry point, which builds on @golemui/lit-utils/ssr.
            '@lit-labs/ssr',
          ],
        },
      ],
    },
    languageOptions: {
      parser: await import('jsonc-eslint-parser'),
    },
  },
];
