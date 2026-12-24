// @vitest-environment jsdom
import { type ApplicationRef, Component } from '@angular/core';
import {
  type BootstrapContext,
  bootstrapApplication,
  provideClientHydration,
} from '@angular/platform-browser';
import { provideServerRendering, renderApplication } from '@angular/platform-server';
import { preloadFormWidgets } from '@golemui/core';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { FormCoreComponent } from './components/form/form.component';
import { buildConfig, noopValidators, stubWidgetLoaders } from './ssr.fixture';
import { startStore } from './started-store.fixture';

let started = startStore();

@Component({
  standalone: true,
  selector: 'gui-ssr-host',
  imports: [FormCoreComponent],
  template: `<gui-core-form
    [config]="config"
    [validators]="validators"
    [startedStore]="startedStore"
  />`,
})
class StartedStoreHostComponent {
  config = buildConfig();
  validators = noopValidators;
  startedStore = started.store;
}

describe('server markup of a form component with a started store', () => {
  let appRef: ApplicationRef | undefined;

  beforeAll(async () => {
    await preloadFormWidgets({ widgetLoaders: stubWidgetLoaders });
  });

  afterEach(() => {
    appRef?.destroy();
    vi.restoreAllMocks();
  });

  it('shows a second store with the same data with no hydration message', async () => {
    // provideServerRendering must run inside the bootstrap callback. Else the global flag of the
    // server mode stays set, and the bootstrap in the browser fails.
    const html = await renderApplication(
      (context: BootstrapContext) =>
        bootstrapApplication(
          StartedStoreHostComponent,
          { providers: [provideServerRendering(), provideClientHydration()] },
          context,
        ),
      { document: '<html><head></head><body><gui-ssr-host></gui-ssr-host></body></html>' },
    );
    document.body.innerHTML = html.match(/<body[^>]*>([\s\S]*)<\/body>/)?.[1] ?? '';
    const serverInput = document.querySelector('input');
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const consoleWarn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    started = startStore();

    appRef = await bootstrapApplication(StartedStoreHostComponent, {
      providers: [provideClientHydration()],
    });
    await appRef.whenStable();

    expect(serverInput?.value).toBe('Ada');
    expect(document.querySelector('input')).toBe(serverInput);
    expect(document.querySelector('form')?.id).toBe('orders');
    expect(consoleError.mock.calls).toEqual([]);
    expect(consoleWarn.mock.calls).toEqual([]);
    expect(started.actionTypes).toEqual([]);
  });
});
