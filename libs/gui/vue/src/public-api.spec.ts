import { describe, expect, it, vi } from 'vitest';

describe('public exports', () => {
  // On CI widget.loaders.spec.ts runs in parallel and this import waits for its Vite transforms, which can take more than 5 s.
  it('exports these names from the main entry', { timeout: 30_000 }, async () => {
    const entry = await import('./index');

    expect(Object.keys(entry).sort()).toMatchInlineSnapshot(`
      [
        "AppDocumentError",
        "DefaultListItemRenderer",
        "GuiApp",
        "GuiForm",
        "createAppRuntime",
        "createHistoryRouter",
        "createMemoryRouter",
        "createPageRuntime",
        "guiCatalog",
        "tooManyRowsHealthCode",
        "widgetLoaders",
      ]
    `);
  });

  it('exports each function of @golemui/gui-shared/runtime', { timeout: 30_000 }, async () => {
    const entry: { [name: string]: unknown } = await import('./index');
    // With `import()`, the lint rule for lazy libraries forbids each static import of the package.
    const runtimeEntry = await vi.importActual<object>('@golemui/gui-shared/runtime');

    for (const [name, value] of Object.entries(runtimeEntry)) {
      expect(entry[name], name).toBe(value);
    }
  });
});
