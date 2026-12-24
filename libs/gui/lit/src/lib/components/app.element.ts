import type { Dependencies } from '@golemui/gui-shared';
import { initValidators } from '@golemui/gui-validators';
import { createAppComponent } from '@golemui/lit';
import { safeDefine } from '@golemui/lit/internals';
import { widgetLoaders } from '../widget.loaders.js';
import { appParts } from './app-parts.js';

/**
 * Shows a running page body with the widgets of GolemUI. The host creates the runtime, and the
 * element starts it and stops it.
 *
 * Properties: runtime, customWidgetLoaders, itemRenderers, dependencies, errorView and
 * widgetErrorView. The element sends no event: the callbacks of the runtime tell the host
 * everything.
 *
 * @example
 * const runtime = createPageRuntime(body, { name: 'signup', onSubmit: (data) => save(data) });
 * html`<gui-app .runtime=${runtime}></gui-app>`;
 */
export class GuiAppElement extends createAppComponent<Dependencies>({
  widgetLoaders,
  validators: initValidators,
  ...appParts,
}) {}

safeDefine('gui-app', GuiAppElement);

declare global {
  interface HTMLElementTagNameMap {
    'gui-app': GuiAppElement;
  }
}
