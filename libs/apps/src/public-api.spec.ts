import { appEffectNames, appFormatVersion, appReferencePrefixes } from './index';

describe('the public entry of @golemui/apps', () => {
  it('exports exactly these values', async () => {
    const publicApi = await import('./index');

    expect(Object.keys(publicApi).sort()).toMatchInlineSnapshot(`
      [
        "appEffectNames",
        "appFormatVersion",
        "appReferencePrefixes",
        "decodeAppDocument",
        "redactSensitive",
        "upgradeAppDocument",
      ]
    `);
  });

  it('does not export the validator of a page body', async () => {
    const publicApi = await import('./index');

    expect(Object.keys(publicApi)).not.toContain('validatePageBody');
  });

  it('gives 1 as the newest version of the format', () => {
    expect(appFormatVersion).toBe(1);
  });

  it('lists the twelve effects of a step', () => {
    expect(appEffectNames).toEqual([
      'navigate',
      'request',
      'reload',
      'set',
      'validate',
      'formData',
      'formErrors',
      'formProp',
      'toast',
      'openDialog',
      'closeDialog',
      'emit',
    ]);
  });

  it('lists the six prefixes of a reference', () => {
    expect(appReferencePrefixes).toEqual([
      'pages',
      'dialogs',
      'sources',
      'handlers',
      'requests',
      'app',
    ]);
  });
});

describe('the entry @golemui/apps/validator', () => {
  it('exports exactly these values', async () => {
    const validatorApi = await import('./validator');

    expect(Object.keys(validatorApi).sort()).toMatchInlineSnapshot(`
      [
        "validateAppDocument",
        "validatePageBody",
      ]
    `);
  });
});

describe('the entry @golemui/apps/operations', () => {
  it('exports exactly these values', async () => {
    const operationsApi = await import('./operations');

    expect(Object.keys(operationsApi).sort()).toMatchInlineSnapshot(`
      [
        "applyOperations",
        "nameWidgets",
      ]
    `);
  });
});

describe('the entry @golemui/apps/runtime', () => {
  it('exports exactly these values', async () => {
    const runtimeApi = await import('./runtime');

    expect(Object.keys(runtimeApi).sort()).toMatchInlineSnapshot(`
      [
        "AppDocumentError",
        "createAppRuntime",
        "createHistoryRouter",
        "createMemoryRouter",
        "createPageRuntime",
        "tooManyRowsHealthCode",
      ]
    `);
  });
});

describe('the entry @golemui/apps/agent', () => {
  it('exports exactly these values', async () => {
    const agentApi = await import('./agent');

    expect(Object.keys(agentApi).sort()).toMatchInlineSnapshot(`
      [
        "describeAppFormat",
        "describeData",
        "describeIssues",
        "describePageFormat",
        "describeWidgets",
      ]
    `);
  });
});

describe('the entry @golemui/apps/internals', () => {
  it('exports exactly these values', async () => {
    const internals = await import('./internals');

    expect(Object.keys(internals).sort()).toMatchInlineSnapshot(`
      [
        "appTexts",
        "connectAppRoot",
        "createAppFormConfig",
        "createAppViewSource",
        "dialogTitleId",
        "followVisibility",
        "isHidden",
        "leaveTitleId",
        "loadSurfaceWidgets",
        "numberOf",
        "pageErrorContent",
        "widgetErrorContent",
      ]
    `);
  });
});
