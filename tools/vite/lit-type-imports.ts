/**
 * Replaces `lit-html` by `lit` in the import paths of a declaration file. TypeScript writes the
 * inferred type of a template as `import('lit-html').TemplateResult`, but the packages declare only
 * `lit` as a peer. `lit` exports the types of `lit-html`, `lit-html/directive.js` and
 * `lit-html/directives/*` under the same paths. Every other path stays, because `lit` does not have
 * all of them, such as `static.js`. `npm run test:package-imports` then reports `lit-html`.
 *
 * @param declarations - The text of a `.d.ts` file.
 * @returns The text with the changed import paths.
 * @example
 * importTypesFromLit("render(): import('lit-html').TemplateResult<1>;");
 * // "render(): import('lit').TemplateResult<1>;"
 */
export function importTypesFromLit(declarations: string): string {
  return declarations.replace(
    /(['"])lit-html(\/directive\.js|\/directives\/[\w-]+\.js)?\1/g,
    '$1lit$2$1',
  );
}
