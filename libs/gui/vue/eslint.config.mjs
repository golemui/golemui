import baseConfig from '../../../eslint.config.mjs';
import relativeImportExtensions from '../../../tools/eslint/relative-import-extensions.mjs';
import vuePlugin from 'eslint-plugin-vue';
import vueParser from 'vue-eslint-parser';
import tsParser from '@typescript-eslint/parser';

export default [
  ...baseConfig,
  ...relativeImportExtensions,
  ...vuePlugin.configs['flat/recommended'],
  {
    files: ['**/*.vue'],
    languageOptions: {
      parser: vueParser,
      parserOptions: {
        parser: tsParser,
        extraFileExtensions: ['.vue'],
        ecmaVersion: 'latest',
        sourceType: 'module',
      },
    },
    rules: {
      'vue/multi-word-component-names': 'off',
      'vue/max-attributes-per-line': 'off',
      'vue/singleline-html-element-content-newline': 'off',
      'vue/html-self-closing': 'off',
      'vue/attributes-order': 'off',
      'vue/no-v-html': 'off',
      'vue/attribute-hyphenation': 'off',
      'vue/v-on-event-hyphenation': 'off',
    },
  },
  {
    files: ['**/*.ts', '**/*.js'],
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
            // Cypress is a dev/test-only dependency; ignore the cypress folder
            // so its imports aren't checked against the lib's peerDependencies.
            '{projectRoot}/cypress/**/*',
            '{projectRoot}/cypress.config.ts',
          ],
          ignoredDependencies: [
            '@nx/vite',
            'vite',
            'vite-plugin-dts',
            '@nx/dependency-checks',
            '@vitejs/plugin-vue',
            // These are imported only inside .vue SFCs; the dep-check plugin
            // doesn't parse Vue files so we must whitelist them explicitly.
            '@golemui/vue',
            '@golemui/gui-components',
            '@golemui/gui-validators',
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
