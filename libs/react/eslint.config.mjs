import nx from '@nx/eslint-plugin';
import baseConfig from '../../eslint.config.mjs';
import relativeImportExtensions from '../../tools/eslint/relative-import-extensions.mjs';

export default [
  ...baseConfig,
  ...nx.configs['flat/react'],
  {
    files: ['**/*.ts', '**/*.tsx', '**/*.js', '**/*.jsx'],
    // Override or add rules here
    rules: {},
  },
  {
    files: ['**/*.json'],
    rules: {
      '@nx/dependency-checks': [
        'error',
        {
          ignoredFiles: [
            '{projectRoot}/eslint.config.{js,cjs,mjs,ts,cts,mts}',
            // Test-only renderer for the headless spec. The library never imports `react-reconciler`.
            '{projectRoot}/src/lib/object-renderer.fixture.ts',
          ],
          ignoredDependencies: [
            '@nx/vite',
            'vite',
            'vite-plugin-dts',
            '@nx/dependency-checks',
            '@vitejs/plugin-react',
          ],
        },
      ],
    },
    languageOptions: {
      parser: await import('jsonc-eslint-parser'),
    },
  },
  // After the React preset of Nx, which sets the same rule.
  ...relativeImportExtensions,
];
