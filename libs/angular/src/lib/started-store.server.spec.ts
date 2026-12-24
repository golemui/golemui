// @vitest-environment node
import { Component } from '@angular/core';
import {
  type BootstrapContext,
  bootstrapApplication,
  provideClientHydration,
} from '@angular/platform-browser';
import { provideServerRendering, renderApplication } from '@angular/platform-server';
import { preloadFormWidgets } from '@golemui/core';
import { beforeAll, describe, expect, it } from 'vitest';
import { FormCoreComponent } from './components/form/form.component';
import { buildConfig, noopValidators, stubWidgetLoaders } from './ssr.fixture';
import { startStore } from './started-store.fixture';

// Dev-mode style handling reads the global document for the base href. A Node process has
// none, so this stub provides a document with an empty head.
(globalThis as { document?: unknown }).document ??= {
  head: { querySelector: () => null },
  baseURI: 'http://localhost/',
};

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

// provideServerRendering must run inside the bootstrap callback. Else the global flag of the
// server mode stays set after the render.
const renderForm = () =>
  renderApplication(
    (context: BootstrapContext) =>
      bootstrapApplication(
        StartedStoreHostComponent,
        { providers: [provideServerRendering(), provideClientHydration()] },
        context,
      ),
    { document: '<html><head></head><body><gui-ssr-host></gui-ssr-host></body></html>' },
  );

describe('a server render of a form component with a started store', () => {
  beforeAll(async () => {
    await preloadFormWidgets({ widgetLoaders: stubWidgetLoaders });
  });

  it('has the values, the name and the direction of the store, sends no action and leaves no subscription', async () => {
    started = startStore({ data: { firstName: 'Grace', lastName: 'Hopper' }, lang: 'ar' });

    const html = await renderForm();

    expect(html).toContain('value="Grace"');
    expect(html).toContain('value="Hopper"');
    expect(html).toMatch(/<form[^>]* id="orders"/);
    expect(html).toMatch(/<form[^>]* dir="rtl"/);
    expect(started.actionTypes).toEqual([]);
    expect(started.subscriptionCount()).toBeGreaterThan(0);
    expect(started.openSubscriptionCount()).toBe(0);
  });
});
