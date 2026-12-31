// @vitest-environment jsdom
import { type ApplicationRef, Component, type Type } from '@angular/core';
import {
  type BootstrapContext,
  bootstrapApplication,
  provideClientHydration,
} from '@angular/platform-browser';
import { provideServerRendering, renderApplication } from '@angular/platform-server';
import type { GuiAppRuntime } from '@golemui/apps/internals';
import { type FormWidget, preloadFormWidgets, type WithWidget } from '@golemui/core';
import { afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import {
  appRuntime,
  appWidgetLoaders,
  pageBody,
  recordedRuntime,
  startsAndStops,
  TestAppComponent,
} from './app.fixture';
import { type ActionAdapter, lastAdapter } from './ssr.fixture';

/**
 * The server render of the component that shows a running app, and its hydration in the browser.
 *
 * Run: npx vitest run --config libs/angular/vite.config.mts src/lib/app.hydration.spec.ts
 */

@Component({ selector: 'gui-stub-rule', template: '<hr />' })
class RuleComponent implements WithWidget {
  widget!: FormWidget<string>;
}

const loadRule = vi.fn(async (): Promise<Type<WithWidget>> => RuleComponent);
let runtime: GuiAppRuntime;
let appRef: ApplicationRef | undefined;
let consoleError: ReturnType<typeof vi.spyOn>;
let consoleWarn: ReturnType<typeof vi.spyOn>;

@Component({
  selector: 'gui-ssr-host',
  imports: [TestAppComponent],
  template: `<gui-test-app [runtime]="runtime" [customWidgetLoaders]="customWidgetLoaders" />`,
})
class SsrAppHostComponent {
  runtime = runtime;
  customWidgetLoaders = { 'acme-widget': loadRule };
}

const query = <E extends Element = HTMLElement>(selector: string) =>
  document.body.querySelector<E>(selector);
const surface = () => query('.gui-app-surface');
const nameInput = () => query<HTMLInputElement>('input[name="name"]');

/** Renders the host on a server, and puts the markup into the document. */
const renderOnServer = async () => {
  // `provideServerRendering` must run after the platform exists, so it stands in the callback.
  const html = await renderApplication(
    (context: BootstrapContext) =>
      bootstrapApplication(
        SsrAppHostComponent,
        { providers: [provideServerRendering(), provideClientHydration()] },
        context,
      ),
    { document: '<html><head></head><body><gui-ssr-host></gui-ssr-host></body></html>' },
  );
  // The hydration needs the markers beside the host element too.
  document.body.innerHTML = html.match(/<body[^>]*>([\s\S]*)<\/body>/)?.[1] ?? '';
};

const hydrate = async () => {
  appRef = await bootstrapApplication(SsrAppHostComponent, {
    providers: [provideClientHydration()],
  });
  await appRef.whenStable();
};

beforeAll(async () => {
  await preloadFormWidgets({ widgetLoaders: appWidgetLoaders });
});

beforeEach(() => {
  consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined);
  consoleWarn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
});

afterEach(() => {
  appRef?.destroy();
  appRef = undefined;
  document.body.innerHTML = '';
  // Angular writes a warning for a wrong hydration.
  const calls = [...consoleError.mock.calls, ...consoleWarn.mock.calls];
  vi.restoreAllMocks();
  expect(calls).toEqual([]);
});

it('has the page with its data, starts nothing on the server, and the browser takes its markup', async () => {
  const recorded = recordedRuntime(pageBody, { data: { name: 'Ada' } });
  recorded.page.setError({ message: 'Offline' });
  runtime = recorded;

  await renderOnServer();
  expect(recorded.calls).toEqual([]);
  expect(nameInput()?.value).toBe('Ada');
  expect(query('.gui-app-error')?.textContent).toBe('Offline');
  expect(surface()?.hasAttribute('inert')).toBe(true);
  const nameElement = nameInput();

  await hydrate();
  expect(nameInput()).toBe(nameElement);
  expect(startsAndStops(recorded)).toEqual(['start']);
});

it('has no page on the server before the code of an own widget is loaded', async () => {
  const recorded = recordedRuntime([{ kind: 'display', type: 'acme-widget', uid: 'map' }]);
  runtime = recorded;

  await renderOnServer();

  expect(surface()).toBeNull();
  expect(query('.gui-app-messages')).not.toBeNull();
  expect(loadRule).not.toHaveBeenCalled();
  expect(recorded.calls).toEqual([]);
});

it('draws no dialog on the server, and the browser draws it after it takes the page', async () => {
  const app = appRuntime();
  runtime = app;
  await renderOnServer();
  await hydrate();
  lastAdapter<ActionAdapter>('about').onClick();
  await app.idle();
  appRef?.destroy();
  expect(app.view.surfaces()).toHaveLength(2);

  await renderOnServer();
  expect(surface()?.dataset['kind']).toBe('page');
  expect(query('dialog')).toBeNull();
  const page = surface();

  await hydrate();
  expect(surface()).toBe(page);
  expect(query('dialog h2')?.textContent).toBe('about');
  app.dispose();
});
