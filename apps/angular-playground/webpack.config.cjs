/**
 * The library sources import `./name.js`, and the file is `name.ts`. Webpack does not know this
 * rule of TypeScript, and the builder of Angular does not set it.
 */
module.exports = {
  resolve: { extensionAlias: { '.js': ['.ts', '.js'] } },
};
