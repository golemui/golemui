import { ChangeDetectionStrategy, Component, input, type Type } from '@angular/core';
import {
  type AngularItemRenderer,
  type AppErrorView,
  provideWidgetSet,
  type WidgetErrorView,
  WidgetSetAppComponent,
} from '@golemui/angular';
import type { GuiAppRuntime } from '@golemui/apps/internals';
import type { WithWidget } from '@golemui/core';
import type { Dependencies } from '@golemui/gui-shared';
import { initValidators } from '@golemui/gui-validators';
import { widgetLoaders } from '../../widget.loaders';
import { appParts } from './app-parts';

/**
 * Shows a running app or a running page body with the widgets of GolemUI. The host creates the
 * runtime, and the component starts it and stops it. For an app, the component also shows the dialogs
 * and the messages, and writes the title of the document. The callbacks of the runtime tell the host
 * everything, so the component has no output.
 *
 * @example
 * ```ts
 * @Component({
 *   selector: 'app-sign-up',
 *   imports: [GuiApp],
 *   template: `<gui-app [runtime]="runtime" />`,
 * })
 * export class SignUp {
 *   runtime = createPageRuntime(body, { name: 'signup', onSubmit: (data) => save(data) });
 * }
 * ```
 *
 * @example
 * ```ts
 * export class Crm {
 *   private http = inject(HttpClient);
 *   runtime = createAppRuntime(document, {
 *     requests: {
 *       // `run` gives a promise, and `HttpClient` gives an `Observable`.
 *       'orders.list': { readOnly: true, run: () => firstValueFrom(this.http.get('/orders')) },
 *     },
 *   });
 * }
 * ```
 */
@Component({
  selector: 'gui-app',
  standalone: true,
  imports: [WidgetSetAppComponent],
  providers: [provideWidgetSet({ widgetLoaders, validators: initValidators, ...appParts })],
  templateUrl: './app.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'gui-app' },
})
export class GuiApp {
  /**
   * The runtime to show. The component starts it after its first draw, and stops it when Angular
   * destroys the component, when its elements leave the document, or when another runtime comes. With
   * `undefined` the component is empty. Give one runtime to one component at a time.
   *
   * With the runtime of an app, the component also shows the open dialog, the question about unsaved
   * changes and the messages for the user. It writes the title of the page into the title of the
   * document. A host that shows the messages or the title itself gives `onToast` or `onTitle` to the
   * runtime.
   */
  runtime = input.required<GuiAppRuntime | undefined>();
  /**
   * The code of the own widgets of the host, by widget type. A type that GolemUI has too gets the
   * widget of the host. Give it before the runtime or together with it: a page with a type that has
   * no loader shows the error of the page.
   */
  customWidgetLoaders = input<{ [type: string]: () => Promise<Type<WithWidget>> } | undefined>();
  /** The views of list items, by the name that a widget has in `itemRenderer`. */
  itemRenderers = input<{ [name: string]: AngularItemRenderer<any> } | undefined>();
  /** The services that the widgets read, such as a Markdown parser. */
  dependencies = input<Dependencies | undefined>();
  /** Replaces the text for the user in the place of a page that has an error. */
  errorView = input<AppErrorView | undefined>();
  /** Replaces the text for the user in the place of one widget that has an error. */
  widgetErrorView = input<WidgetErrorView | undefined>();
}
