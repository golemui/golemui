import type { AppRuntime, AppRuntimeOptions, PageRuntimeOptions } from '@golemui/apps/runtime';
import type { AppCatalog } from '@golemui/apps';
import type { ValidatorFn } from '@golemui/core';
import { describe, expect, expectTypeOf, it } from 'vitest';
import {
  createAppRuntime,
  createPageRuntime,
  type GuiAppRuntimeOptions,
  type GuiPageRuntimeOptions,
  type PageRuntime,
} from './runtime';

// The type check of vitest (`test.typecheck` in vite.config.ts) reads this file. No test calls the
// functions below, because only their types count.

type Host = { catalog: AppCatalog; validator: ValidatorFn<any> };

const pageRuntimes = ({ catalog, validator }: Host) => [
  createPageRuntime([], { name: 'signup' }),
  createPageRuntime([], { name: 'signup', catalog, validator }),
  createPageRuntime([], { name: 'signup', catalog: undefined, validator: undefined }),
  createPageRuntime([], { name: 'signup', onSubmit: (data) => Object.keys(data) }),
  // @ts-expect-error a page body needs the options
  createPageRuntime([]),
  // @ts-expect-error a page body needs a name
  createPageRuntime([], {}),
  // @ts-expect-error `title` is no option of a page body
  createPageRuntime([], { name: 'signup', title: 'Sign up' }),
  // @ts-expect-error `requests` is an option of an app only
  createPageRuntime([], { name: 'signup', requests: {} }),
  // @ts-expect-error `onSubmit` is a function
  createPageRuntime([], { name: 'signup', onSubmit: 'save' }),
  // @ts-expect-error `onSubmit` gets an object and no text
  createPageRuntime([], { name: 'signup', onSubmit: (data: string) => data.length }),
];

const appRuntimes = ({ catalog, validator }: Host) => [
  createAppRuntime({}),
  createAppRuntime({}, {}),
  createAppRuntime({}, { catalog, validator }),
  createAppRuntime({}, { catalog: undefined, validator: undefined }),
  // @ts-expect-error `title` is no option of an app
  createAppRuntime({}, { title: 'Shop' }),
  // @ts-expect-error `onSubmit` is an option of a page body only
  createAppRuntime({}, { onSubmit: () => undefined }),
  // @ts-expect-error the catalog is an object with one entry for each widget type
  createAppRuntime({}, { catalog: ['textinput'] }),
];

describe('the types of @golemui/gui-shared/runtime', () => {
  it('checks the calls above', () => {
    expect([pageRuntimes, appRuntimes]).toHaveLength(2);
  });

  it('gives the runtime types of @golemui/apps', () => {
    expectTypeOf(createPageRuntime).returns.toEqualTypeOf<PageRuntime>();
    expectTypeOf(createAppRuntime).returns.toEqualTypeOf<AppRuntime>();
  });

  it('has the options of @golemui/apps, with an optional catalog', () => {
    expectTypeOf<Omit<GuiPageRuntimeOptions, 'catalog'>>().toEqualTypeOf<
      Omit<PageRuntimeOptions, 'catalog'>
    >();
    expectTypeOf<Omit<GuiAppRuntimeOptions, 'catalog'>>().toEqualTypeOf<
      Omit<AppRuntimeOptions, 'catalog'>
    >();
    expectTypeOf<GuiPageRuntimeOptions['catalog']>().toEqualTypeOf<AppCatalog | undefined>();
    expectTypeOf<GuiAppRuntimeOptions['catalog']>().toEqualTypeOf<AppCatalog | undefined>();
  });
});
