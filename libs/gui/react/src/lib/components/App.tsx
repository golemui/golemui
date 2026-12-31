import type { Dependencies } from '@golemui/gui-shared';
import { initValidators } from '@golemui/gui-validators';
import {
  createAppComponent,
  type WidgetSetAppComponent,
  type WidgetSetAppProps,
} from '@golemui/react';
import { widgetLoaders } from '../widget.loaders.js';
import { appParts } from './app-parts.js';

/** The props of {@link GuiApp}. Each other prop is an attribute of its root element. */
export type GuiAppProps = WidgetSetAppProps<Dependencies>;

/**
 * Shows a running app or a running page body with the widgets of GolemUI. The host creates the
 * runtime, and the component starts it and stops it. For an app, the component also shows the dialogs
 * and the messages, and writes the title of the document. The callbacks of the runtime tell the host
 * everything.
 *
 * @example
 * const runtime = createPageRuntime(body, { name: 'signup', onSubmit: (data) => save(data) });
 *
 * export const SignUp = () => <GuiApp runtime={runtime} />;
 *
 * @example
 * const runtime = createAppRuntime(document, {
 *   requests: { 'orders.list': { readOnly: true, run: () => api.get('/orders') } },
 * });
 *
 * export const Orders = () => <GuiApp runtime={runtime} />;
 */
export const GuiApp: WidgetSetAppComponent<Dependencies> = createAppComponent<Dependencies>({
  widgetLoaders,
  validators: initValidators,
  ...appParts,
});

GuiApp.displayName = 'GuiApp';
