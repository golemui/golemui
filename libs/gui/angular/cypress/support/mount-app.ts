import { createComponent, NgZone, provideZoneChangeDetection } from '@angular/core';
import { createApplication } from '@angular/platform-browser';
import { guiCatalog } from '@golemui/gui-shared/runtime';
import { initValidators } from '@golemui/gui-validators';
import { afterTwoFrames } from '@golemui/ui-testing';
import type { AppMountOptions, AppTestHost, MountedApp } from '@golemui/ui-testing/app-features';
import { AppHostComponent } from '../components/app-host/app-host.component';

/**
 * Each call has a container and an Angular application of its own, so two components can stand beside
 * each other. The zone draws at the end of `zone.run`, and another change draws in the next frame. So
 * it uses no timer.
 */
const mountApp = (options: AppMountOptions): Cypress.Chainable<MountedApp> =>
  cy.then(async () => {
    const container = document.createElement('div');
    document.querySelector('[data-cy-root]')?.append(container);
    const application = await createApplication({ providers: [provideZoneChangeDetection()] });
    const zone = application.injector.get(NgZone);
    const host = createComponent(AppHostComponent, {
      environmentInjector: application.injector,
      hostElement: container,
    });
    const showOptions = (next: AppMountOptions | undefined) =>
      zone.run(() => host.setInput('options', next));

    application.attachView(host.hostView);
    showOptions(options);
    const root = container.querySelector<HTMLElement>('.gui-app') as HTMLElement;

    const app: MountedApp = {
      root: () => root,
      async show(next) {
        // The host draws again also for the same options.
        showOptions({ ...next });
        await afterTwoFrames();
      },
      move: (parent) => parent.append(container),
      unmount() {
        showOptions(undefined);
        application.destroy();
        container.remove();
      },
    };
    return app;
  });

/** What the suites of a running app need of Angular. */
export const appTestHost: AppTestHost = {
  catalog: guiCatalog,
  validator: initValidators(),
  restartsAfterMove: false,
  mount: mountApp,
};
