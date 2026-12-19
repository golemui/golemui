// The declaration files keep the relative import paths of the source. A host with node16 or
// nodenext module resolution resolves a relative path of an ES module only with its extension.
//
// A regular expression of a selector cannot contain a slash, so `\u002F` stands for it.
const PATH_WITH_NO_EXTENSION =
  '/^\\.{1,2}(\\u002F(?!.*\\.(js|json|css|scss|svg|vue)(\\?.*)?$).*)?$/';

const message =
  'Write the `.js` extension in a relative import: `./name.js` for `name.ts` or `name.tsx`, and `./folder/index.js` for a folder.';

export default [
  {
    files: ['**/src/**/*.ts', '**/src/**/*.tsx', '**/src/**/*.vue'],
    ignores: ['**/*.spec.ts', '**/*.spec.tsx'],
    rules: {
      'no-restricted-syntax': [
        'error',
        ...[
          `ImportDeclaration[source.value=${PATH_WITH_NO_EXTENSION}]`,
          `ExportNamedDeclaration[source.value=${PATH_WITH_NO_EXTENSION}]`,
          `ExportAllDeclaration[source.value=${PATH_WITH_NO_EXTENSION}]`,
          `ImportExpression[source.value=${PATH_WITH_NO_EXTENSION}]`,
          `TSImportType[argument.literal.value=${PATH_WITH_NO_EXTENSION}]`,
        ].map((selector) => ({ selector, message })),
      ],
    },
  },
];
