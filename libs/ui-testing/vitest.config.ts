// The suites run in Cypress, in the package of each framework. Vitest runs only the specs that
// need no browser.
export default {
  cacheDir: '../../node_modules/.vite/libs/ui-testing',
  test: {
    name: 'ui-testing',
    watch: false,
    environment: 'node',
    include: ['src/**/*.spec.ts'],
    reporters: ['default'],
  },
};
