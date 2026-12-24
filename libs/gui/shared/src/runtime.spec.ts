import type { AppCatalog } from '@golemui/apps';
import {
  createAppRuntime as createAppRuntimeOfApps,
  createMemoryRouter,
  createPageRuntime as createPageRuntimeOfApps,
  type PageRuntime,
} from '@golemui/apps/runtime';
import type { ValidatorFn } from '@golemui/core';
import { initValidators } from '@golemui/gui-validators';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { guiCatalog } from './catalog';
import { createAppRuntime, createPageRuntime, type GuiPageRuntimeOptions } from './runtime';

// The real functions, with a record of their calls.
vi.mock('@golemui/apps/runtime', async (importOriginal) => {
  const original = await importOriginal<{
    createAppRuntime: typeof createAppRuntimeOfApps;
    createPageRuntime: typeof createPageRuntimeOfApps;
  }>();
  return {
    ...original,
    createAppRuntime: vi.fn(original.createAppRuntime),
    createPageRuntime: vi.fn(original.createPageRuntime),
  };
});
vi.mock('@golemui/gui-validators', async (importOriginal) => {
  const original = await importOriginal<{ initValidators: typeof initValidators }>();
  return { ...original, initValidators: vi.fn(original.initValidators) };
});

const requiredEmail = {
  kind: 'input',
  type: 'textinput',
  uid: 'email',
  path: 'email',
  validator: { type: 'string', required: true },
};

/** A document with one page that has a validation rule. */
const appWithRule = () => ({
  formatVersion: 1,
  start: 'pages.start',
  pages: { start: { path: '/', body: [requiredEmail] } },
});

/** A validator of a host that finds no fault in a value. */
const acceptAll: ValidatorFn<any> = () => ({
  '~standard': { version: 1, vendor: 'spec', validate: (value) => ({ value }) },
});

const badge = { kind: 'display', type: 'acme-badge', props: { label: 'New' } };
const catalogWithBadge: AppCatalog = {
  ...guiCatalog,
  'acme-badge': {
    kind: 'display',
    events: [],
    props: { label: { type: 'string' } },
  },
};

/** The options that the functions of `@golemui/apps/runtime` got in the last call. */
const lastPageOptions = () => vi.mocked(createPageRuntimeOfApps).mock.lastCall?.[1];
const lastAppOptions = () => vi.mocked(createAppRuntimeOfApps).mock.lastCall?.[1];

beforeEach(() => {
  vi.mocked(createPageRuntimeOfApps).mockClear();
  vi.mocked(createAppRuntimeOfApps).mockClear();
});

describe('createPageRuntime', () => {
  /** Submits the page and gives the calls of `onSubmit`. */
  const submit = async (options: Partial<GuiPageRuntimeOptions>) => {
    const onSubmit = vi.fn();
    const runtime = createPageRuntime([requiredEmail], { name: 'signup', onSubmit, ...options });
    runtime.start();
    runtime.view.handleFormSubmit(runtime.view.surfaces()[0].key);
    await runtime.idle();
    return onSubmit.mock.calls;
  };

  it('checks a page with a required input when the host gives no catalog and no validator', async () => {
    expect(await submit({})).toEqual([]);
    expect(await submit({ data: { email: 'ada@example.com' } })).toEqual([
      [{ email: 'ada@example.com' }],
    ]);
    expect(lastPageOptions()?.catalog).toBe(guiCatalog);
  });

  it('uses the defaults for a catalog and a validator with the value undefined', async () => {
    expect(await submit({ catalog: undefined, validator: undefined })).toEqual([]);
    expect(lastPageOptions()?.catalog).toBe(guiCatalog);
    expect(lastPageOptions()?.validator).toBeTypeOf('function');
  });

  it('uses the catalog of the host', () => {
    expect(() => createPageRuntime([badge], { name: 'news' })).toThrow('acme-badge');

    const runtime = createPageRuntime([badge], { name: 'news', catalog: catalogWithBadge });

    expect(runtime.view.surfaces()).toHaveLength(1);
    expect(lastPageOptions()?.catalog).toBe(catalogWithBadge);
  });

  it('uses the validator of the host', async () => {
    // The required input is empty, so the validator of GolemUI stops this submit.
    expect(await submit({ validator: acceptAll })).toHaveLength(1);
    expect(lastPageOptions()?.validator).toBe(acceptAll);
  });

  it('gives each other option of the host to the runtime unchanged', () => {
    const options: GuiPageRuntimeOptions = {
      name: 'signup',
      functions: { upper: (value) => String(value).toUpperCase() },
      hostEvents: { saved: {} },
      validators: { string: {} },
      allowedWidgets: ['textinput'],
      imageOrigins: 'any',
      validateOn: 'submit',
      localization: undefined,
      limits: { steps: 1000 },
      devTools: false,
      states: {},
      data: { email: 'ada@example.com' },
      values: { plan: 'team' },
      onEvent: vi.fn(),
      onHealth: vi.fn(),
      onIssue: vi.fn(),
      onWidgetErrors: vi.fn(),
      onSubmit: vi.fn(),
    };
    // This test is about the options and not about what the runtime does with them.
    vi.mocked(createPageRuntimeOfApps).mockReturnValueOnce({} as PageRuntime);

    createPageRuntime([requiredEmail], options);

    const received = { ...lastPageOptions() } as { [name: string]: unknown };
    expect(Object.keys(received).sort()).toEqual(
      [...Object.keys(options), 'catalog', 'validator'].sort(),
    );
    for (const [name, value] of Object.entries(options)) {
      expect(received[name], name).toBe(value);
    }
  });

  it('gives the page body to the runtime unchanged and returns its runtime', () => {
    const body = [requiredEmail];

    const runtime = createPageRuntime(body, { name: 'signup' });

    const { calls, results } = vi.mocked(createPageRuntimeOfApps).mock;
    expect(calls[0][0]).toBe(body);
    expect(results[0].value).toBe(runtime);
  });

  it('does not change the options object of the host', () => {
    const options: GuiPageRuntimeOptions = { name: 'signup', catalog: undefined };
    const before = { ...options };
    Object.freeze(options);

    createPageRuntime([requiredEmail], options);

    expect(options).toStrictEqual(before);
  });

  it('calls the callbacks of a class instance, with the fields of the instance', async () => {
    const submits: unknown[] = [];
    class SignupOptions implements GuiPageRuntimeOptions {
      name = 'signup';
      data = { email: 'ada@example.com' };

      onSubmit(data: unknown) {
        submits.push([this.name, data]);
      }
    }
    const runtime = createPageRuntime([requiredEmail], new SignupOptions());
    runtime.start();

    runtime.view.handleFormSubmit(runtime.view.surfaces()[0].key);
    await runtime.idle();

    expect(submits).toEqual([['signup', { email: 'ada@example.com' }]]);
  });

  it('takes the catalog and the validator of a class that has them as getters', () => {
    class BadgeOptions implements GuiPageRuntimeOptions {
      name = 'badges';

      get catalog() {
        return catalogWithBadge;
      }

      get validator() {
        return acceptAll;
      }
    }

    createPageRuntime([badge], new BadgeOptions());

    const [, options] = vi.mocked(createPageRuntimeOfApps).mock.calls[0];
    expect(options.catalog).toBe(catalogWithBadge);
    expect(options.validator).toBe(acceptAll);
  });

  // A host with no TypeScript can forget the options.
  it.each([[undefined], [null], ['signup'], [[]]])(
    'reports the options %j with the text of the runtime',
    (options) => {
      expect(() => createPageRuntime([], options as unknown as GuiPageRuntimeOptions)).toThrow(
        'createPageRuntime needs an object with the options',
      );
    },
  );
});

describe('createAppRuntime', () => {
  it('starts an app with a required input when the host gives no options', () => {
    const runtime = createAppRuntime(appWithRule());

    expect(runtime.view.surfaces()).toMatchObject([{ id: 'start', health: { status: 'ok' } }]);
    expect(lastAppOptions()?.catalog).toBe(guiCatalog);
    expect(lastAppOptions()?.validator).toBeTypeOf('function');
  });

  it('uses the defaults for a catalog and a validator with the value undefined', () => {
    createAppRuntime(appWithRule(), { catalog: undefined, validator: undefined });

    expect(lastAppOptions()?.catalog).toBe(guiCatalog);
    expect(lastAppOptions()?.validator).toBeTypeOf('function');
  });

  it('uses the catalog and the validator of the host', () => {
    const document = {
      ...appWithRule(),
      pages: { start: { path: '/', body: [requiredEmail, badge] } },
    };
    expect(() => createAppRuntime(document)).toThrow('acme-badge');

    createAppRuntime(document, { catalog: catalogWithBadge, validator: acceptAll });

    expect(lastAppOptions()?.catalog).toBe(catalogWithBadge);
    expect(lastAppOptions()?.validator).toBe(acceptAll);
  });

  it('gives each other option of the host to the runtime unchanged', () => {
    const options = {
      name: 'shop',
      requests: { 'orders.list': { readOnly: true, run: () => [] } },
      router: createMemoryRouter('/'),
      agentWritable: [],
      approveChange: () => true,
      onToast: vi.fn(),
      onTitle: vi.fn(),
      onEvent: vi.fn(),
    };

    createAppRuntime(appWithRule(), options);

    expect(lastAppOptions()).toStrictEqual({
      ...options,
      catalog: guiCatalog,
      validator: expect.any(Function),
    });
  });

  it('does not change the options object of the host', () => {
    const options = Object.freeze({ name: 'shop' });

    createAppRuntime(appWithRule(), options);

    expect(options).toStrictEqual({ name: 'shop' });
  });

  it('reports the options null with the text of the runtime', () => {
    expect(() => createAppRuntime(appWithRule(), null as never)).toThrow(
      'createAppRuntime needs an object with the options',
    );
  });
});

describe('the default validator', () => {
  /** A new copy of the entry, as after the start of a program. */
  const importEntry = async () => {
    vi.resetModules();
    vi.mocked(initValidators).mockClear();
    return import('./runtime');
  };

  it('is created at the first call and not at the import, and one time for all calls', async () => {
    const entry = await importEntry();
    expect(initValidators).not.toHaveBeenCalled();

    entry.createPageRuntime([requiredEmail], { name: 'signup' });
    expect(initValidators).toHaveBeenCalledTimes(1);
    expect(initValidators).toHaveBeenCalledWith();

    entry.createPageRuntime([requiredEmail], { name: 'contact' });
    entry.createAppRuntime(appWithRule());
    expect(initValidators).toHaveBeenCalledTimes(1);
  });

  it('is not created for a host that gives a validator', async () => {
    const entry = await importEntry();

    entry.createPageRuntime([requiredEmail], { name: 'signup', validator: acceptAll });
    entry.createAppRuntime(appWithRule(), { validator: acceptAll });

    expect(initValidators).not.toHaveBeenCalled();
  });
});

describe('the entry @golemui/gui-shared/runtime', () => {
  it('exports these names', async () => {
    const entry = await import('./runtime');

    expect(Object.keys(entry).sort()).toMatchInlineSnapshot(`
      [
        "AppDocumentError",
        "createAppRuntime",
        "createHistoryRouter",
        "createMemoryRouter",
        "createPageRuntime",
        "guiCatalog",
        "tooManyRowsHealthCode",
      ]
    `);
  });

  it('is an entry of the package for `import` and for `require`, with its types', () => {
    const manifest = JSON.parse(readFileSync(join(__dirname, '../package.json'), 'utf-8'));

    expect(manifest.exports['./runtime']).toEqual({
      types: './runtime.d.ts',
      import: './runtime.js',
      require: './runtime.umd.cjs',
    });
    expect(manifest.files).toEqual(
      expect.arrayContaining(['runtime.d.ts', 'runtime.js', 'runtime.umd.cjs']),
    );
  });
});
