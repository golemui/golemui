import { nxCopyAssetsPlugin } from '@nx/vite/plugins/nx-copy-assets.plugin';
import { nxViteTsPaths } from '@nx/vite/plugins/nx-tsconfig-paths.plugin';
import { defineConfig } from 'vite';
import dts from 'vite-plugin-dts';
import { join } from 'path';
import { compileStyles } from '../../../tools/vite/compile-styles';
import { customElementsManifest } from '../../../tools/vite/custom-elements-manifest';
import { keepIdleViteConnections } from '../../../tools/vite/keep-idle-connections';
import { importTypesFromLit } from '../../../tools/vite/lit-type-imports';

// The public stylesheets. index.css is tokens.css plus components.css.
const STYLES: Record<string, string> = {
  'src/styles/tokens.scss': 'lib/styles/tokens.css',
  'src/styles/components.scss': 'lib/styles/components.css',
  'src/styles/index.scss': 'lib/styles/index.css',
  'src/styles/themes/clay.scss': 'lib/styles/themes/clay.css',
};

export default defineConfig(() => ({
  root: __dirname,
  cacheDir: '../../../node_modules/.vite/libs/gui/components',
  plugins: [
    nxViteTsPaths(),
    nxCopyAssetsPlugin(['*.md']),
    dts({
      entryRoot: 'src',
      tsconfigPath: join(__dirname, 'tsconfig.lib.json'),
      pathsToAliases: false,
      beforeWriteFile: (filePath, content) => ({
        filePath,
        content: importTypesFromLit(content),
      }),
    }),
    compileStyles(__dirname, STYLES),
    customElementsManifest(__dirname),
    keepIdleViteConnections(),
  ],
  // Configuration for building your library.
  build: {
    outDir: '../../../dist/libs/gui/components',
    emptyOutDir: true,
    reportCompressedSize: true,
    lib: {
      entry: {
        index: 'src/index.ts',
        internals: 'src/internals.ts',
        react: 'src/react.ts',
        ssr: 'src/ssr.ts',
        nuxt: 'src/nuxt.ts',
        'nuxt-server-plugin': 'src/nuxt-server-plugin.ts',
        'lib/components/accordion': 'src/lib/components/accordion.ts',
        'lib/components/accordion-item': 'src/lib/components/accordion-item.ts',
        'lib/components/alert': 'src/lib/components/alert.ts',
        'lib/components/badge': 'src/lib/components/badge.ts',
        'lib/components/breadcrumb': 'src/lib/components/breadcrumb.ts',
        'lib/components/button': 'src/lib/components/button.ts',
        'lib/components/calendar': 'src/lib/components/calendar.ts',
        'lib/components/chart': 'src/lib/components/chart.ts',
        'lib/components/checkbox': 'src/lib/components/checkbox.ts',
        'lib/components/checkbox-group': 'src/lib/components/checkbox-group.ts',
        'lib/components/currency': 'src/lib/components/currency.ts',
        'lib/components/date-input': 'src/lib/components/date-input.ts',
        'lib/components/date-picker': 'src/lib/components/date-picker.ts',
        'lib/components/date-time-calendar': 'src/lib/components/date-time-calendar.ts',
        'lib/components/date-time-input': 'src/lib/components/date-time-input.ts',
        'lib/components/date-time-picker': 'src/lib/components/date-time-picker.ts',
        'lib/components/dialog': 'src/lib/components/dialog.ts',
        'lib/components/dropdown': 'src/lib/components/dropdown.ts',
        'lib/components/errors': 'src/lib/components/errors.ts',
        'lib/components/file-upload': 'src/lib/components/file-upload.ts',
        'lib/components/label': 'src/lib/components/label.ts',
        'lib/components/link': 'src/lib/components/link.ts',
        'lib/components/list': 'src/lib/components/list.ts',
        'lib/components/markdown': 'src/lib/components/markdown.ts',
        'lib/components/markdown-text': 'src/lib/components/markdown-text.ts',
        'lib/components/menu': 'src/lib/components/menu.ts',
        'lib/components/menu-button': 'src/lib/components/menu-button.ts',
        'lib/components/toast': 'src/lib/components/toast.ts',
        'lib/components/multi-dropdown': 'src/lib/components/multi-dropdown.ts',
        'lib/components/multi-file-upload': 'src/lib/components/multi-file-upload.ts',
        'lib/components/multi-list': 'src/lib/components/multi-list.ts',
        'lib/components/multi-select-trigger': 'src/lib/components/multi-select-trigger.ts',
        'lib/components/number': 'src/lib/components/number.ts',
        'lib/components/otp': 'src/lib/components/otp.ts',
        'lib/components/password': 'src/lib/components/password.ts',
        'lib/components/pills': 'src/lib/components/pills.ts',
        'lib/components/popover': 'src/lib/components/popover.ts',
        'lib/components/progress': 'src/lib/components/progress.ts',
        'lib/components/radiogroup': 'src/lib/components/radiogroup.ts',
        'lib/components/range-slider': 'src/lib/components/range-slider.ts',
        'lib/components/rating': 'src/lib/components/rating.ts',
        'lib/components/slider': 'src/lib/components/slider.ts',
        'lib/components/spinner': 'src/lib/components/spinner.ts',
        'lib/components/table': 'src/lib/components/table.ts',
        'lib/components/range-calendar': 'src/lib/components/range-calendar.ts',
        'lib/components/range-date-input': 'src/lib/components/range-date-input.ts',
        'lib/components/range-date-picker': 'src/lib/components/range-date-picker.ts',
        'lib/components/range-time-input': 'src/lib/components/range-time-input.ts',
        'lib/components/range-time-picker': 'src/lib/components/range-time-picker.ts',
        'lib/components/range-date-time-calendar': 'src/lib/components/range-date-time-calendar.ts',
        'lib/components/range-date-time-input': 'src/lib/components/range-date-time-input.ts',
        'lib/components/range-date-time-picker': 'src/lib/components/range-date-time-picker.ts',
        'lib/components/multi-range-calendar': 'src/lib/components/multi-range-calendar.ts',
        'lib/components/multi-range-date-input': 'src/lib/components/multi-range-date-input.ts',
        'lib/components/multi-range-date-time-input':
          'src/lib/components/multi-range-date-time-input.ts',
        'lib/components/multi-range-date-time-calendar':
          'src/lib/components/multi-range-date-time-calendar.ts',
        'lib/components/multi-range-date-time-picker':
          'src/lib/components/multi-range-date-time-picker.ts',
        'lib/components/multi-range-time-input': 'src/lib/components/multi-range-time-input.ts',
        'lib/components/multi-range-date-picker': 'src/lib/components/multi-range-date-picker.ts',
        'lib/components/multi-range-time-picker': 'src/lib/components/multi-range-time-picker.ts',
        'lib/components/select': 'src/lib/components/select.ts',
        'lib/components/sidebar': 'src/lib/components/sidebar.ts',
        'lib/components/tab': 'src/lib/components/tab.ts',
        'lib/components/tab-list': 'src/lib/components/tab-list.ts',
        'lib/components/tab-panel': 'src/lib/components/tab-panel.ts',
        'lib/components/tabs': 'src/lib/components/tabs.ts',
        'lib/components/tags': 'src/lib/components/tags.ts',
        'lib/components/textarea': 'src/lib/components/textarea.ts',
        'lib/components/textinput': 'src/lib/components/textinput.ts',
        'lib/components/time-input': 'src/lib/components/time-input.ts',
        'lib/components/time-list': 'src/lib/components/time-list.ts',
        'lib/components/time-picker': 'src/lib/components/time-picker.ts',
        'lib/components/toggle': 'src/lib/components/toggle.ts',
        'lib/components/tooltip': 'src/lib/components/tooltip.ts',
      },
      formats: ['es', 'cjs'],
      fileName: (format, entryName) =>
        format === 'cjs' ? `${entryName}.umd.cjs` : `${entryName}.js`,
    },
    rollupOptions: {
      // External packages that should not be bundled into your library.
      // `lit` must stay external so Node resolves lit's own `node` export condition.
      // Bundling it inlines the browser build, which reads `HTMLElement` at module scope.
      external: [
        /^@golemui\/lit-utils($|\/)/,
        /^@lit-labs\/ssr($|\/)/,
        'lit',
        /^lit\/.+/,
        'lit-html',
        /^lit-html\/.+/,
        '@lit/react',
        'react',
        /^@nuxt\/kit($|\/)/,
      ],
      output: {
        // The React components use hooks, so React Server Components must load them on the
        // client. The elements themselves stay usable on the server.
        banner: (chunk) => (chunk.isEntry && chunk.name === 'react' ? '"use client";' : ''),
      },
    },
  },
  // Pre-bundled for the component tests: discovered mid-run, they made Vite reload, and a spec
  // loading at that moment failed with "Failed to fetch dynamically imported module".
  optimizeDeps: {
    include: ['lit/directives/ref.js', 'lit/static-html.js'],
  },
  test: {
    name: 'gui-components',
    watch: false,
    passWithNoTests: true,
    globals: true,
    environment: 'node',
    include: ['src/**/*.{test,spec}.{js,mjs,cjs,ts,mts,cts,jsx,tsx}'],
    reporters: ['default'],
    coverage: {
      reportsDirectory: '../../../coverage/libs/gui/components',
      provider: 'v8' as const,
    },
  },
}));
