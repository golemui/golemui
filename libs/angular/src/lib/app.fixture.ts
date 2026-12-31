import { NgTemplateOutlet } from '@angular/common';
import { Component, input, type TemplateRef, type Type } from '@angular/core';
import type { AppCatalog } from '@golemui/apps';
import type { AppTexts, GuiAppRuntime } from '@golemui/apps/internals';
import {
  type AppMessage,
  type AppRuntime,
  type AppRuntimeOptions,
  createAppRuntime,
  createPageRuntime,
  type PageRuntime,
  type PageRuntimeOptions,
} from '@golemui/apps/runtime';
import type { I18nTranslator, WithWidget } from '@golemui/core';
import type { AppErrorView, AppWidgetSet, WidgetErrorView } from './components/app/app-widget-set';
import { WidgetSetAppComponent } from './components/app/widget-set-app.component';
import { provideWidgetSet } from './components/form/widget-set-form.component';
import type { AngularItemRenderer } from './components/item-renderers/item-renderer';
import { noopValidators, stubWidgetLoaders } from './ssr.fixture';

/** The code of each widget of the test pages. It loads with no wait after `preloadFormWidgets`. */
export const appWidgetLoaders = { ...stubWidgetLoaders, grid: stubWidgetLoaders.flex };

/** The messages that the component of the specs showed, the oldest first. Clear it between specs. */
export const shownMessages: AppMessage[] = [];

@Component({
  selector: 'gui-stub-dialog',
  imports: [NgTemplateOutlet],
  template: `<dialog open [attr.aria-labelledby]="titleId()">
    <h2 [id]="titleId()">{{ title() }}</h2>
    <ng-container [ngTemplateOutlet]="content()" />
    <button class="close" (click)="onClose()()">x</button>
  </dialog>`,
})
class StubDialogComponent {
  titleId = input.required<string>();
  title = input.required<string>();
  content = input.required<TemplateRef<unknown>>();
  onClose = input.required<() => void>();
}

@Component({
  selector: 'gui-stub-leave-dialog',
  template: `<dialog open class="question" [attr.aria-labelledby]="titleId()">
    <h2 [id]="titleId()">{{ texts().leaveTitle }}</h2>
    <button class="stay" (click)="onAnswer()('stay')">{{ texts().stay }}</button>
    <button class="leave" (click)="onAnswer()('leave')">{{ texts().leave }}</button>
  </dialog>`,
})
class StubLeaveDialogComponent {
  titleId = input.required<string>();
  texts = input.required<AppTexts>();
  onAnswer = input.required<(answer: 'leave' | 'stay') => void>();
}

const testWidgetSet: AppWidgetSet = {
  widgetLoaders: appWidgetLoaders,
  validators: () => noopValidators,
  dialog: StubDialogComponent,
  leaveDialog: StubLeaveDialogComponent,
  showMessage: (_root, message, take) => {
    if (take()) {
      shownMessages.push(message);
    }
  },
};

/** The component of the specs, with the stub widgets of this package. */
@Component({
  selector: 'gui-test-app',
  imports: [WidgetSetAppComponent],
  providers: [provideWidgetSet(testWidgetSet)],
  template: `<gui-widget-set-app
    [runtime]="runtime()"
    [customWidgetLoaders]="customWidgetLoaders()"
    [itemRenderers]="itemRenderers()"
    [dependencies]="dependencies()"
    [errorView]="errorView()"
    [widgetErrorView]="widgetErrorView()"
  />`,
  host: { class: 'gui-app' },
})
export class TestAppComponent {
  runtime = input.required<GuiAppRuntime | undefined>();
  customWidgetLoaders = input<{ [type: string]: () => Promise<Type<WithWidget>> } | undefined>();
  itemRenderers = input<{ [name: string]: AngularItemRenderer<any> } | undefined>();
  dependencies = input<object | undefined>();
  errorView = input<AppErrorView | undefined>();
  widgetErrorView = input<WidgetErrorView | undefined>();
}

const catalog: AppCatalog = {
  textinput: { kind: 'input', events: ['load', 'change', 'blur'] },
  button: { kind: 'action', events: ['click'] },
  text: { kind: 'display', events: [] },
  'acme-widget': { kind: 'display', events: [] },
};

/**
 * Makes a translator with a language that a spec changes.
 *
 * @param texts - The texts by language and key. A key with no text gives the default text.
 * @returns The translator, and the function that changes its language.
 */
export function switchingTranslator(texts: { [lang: string]: { [key: string]: string } } = {}): {
  localization: I18nTranslator;
  change(lang: string): void;
} {
  let lang = 'en';
  const listeners = new Set<(lang: string) => void>();
  return {
    localization: {
      get lang() {
        return lang;
      },
      translate: (key, _params, defaultValue) => texts[lang]?.[key] ?? defaultValue ?? key,
      subscribe(listener) {
        listeners.add(listener);
        return () => listeners.delete(listener);
      },
    },
    change(next) {
      lang = next;
      listeners.forEach((listener) => listener(lang));
    },
  };
}

/** A page with an input for a name, a text that reads it, and a submit button. */
export const pageBody = [
  { kind: 'input', type: 'textinput', uid: 'name', path: 'name', label: 'Name' },
  { kind: 'display', type: 'text', uid: 'greeting', props: { text: 'Hello {{ $form.name }}' } },
  { kind: 'action', type: 'button', uid: 'save', label: 'Save', actionType: 'submit' },
];

/** A page runtime that records the calls of the component. */
export type RecordedRuntime = GuiAppRuntime & {
  readonly page: PageRuntime;
  /** Each `subscribe`, `unsubscribe`, `start` and `stop`, the oldest first. */
  readonly calls: string[];
};

/**
 * Creates a page runtime and records what the component calls.
 *
 * @param body - The widgets of the page.
 * @param options - The options of the runtime that are different from the default.
 * @param onStart - Runs in `start()`, before the real start.
 * @returns The runtime, with a record of the calls.
 */
export function recordedRuntime(
  body: unknown = pageBody,
  options: Partial<PageRuntimeOptions> = {},
  onStart: () => void = () => undefined,
): RecordedRuntime {
  const page = createPageRuntime(body, {
    catalog,
    name: 'signup',
    validator: noopValidators,
    ...options,
  });
  const calls: string[] = [];
  return {
    page,
    calls,
    start() {
      calls.push('start');
      onStart();
      page.start();
    },
    stop() {
      calls.push('stop');
      page.stop();
    },
    view: {
      ...page.view,
      subscribe(listener) {
        calls.push('subscribe');
        const end = page.view.subscribe(listener);
        return () => {
          calls.push('unsubscribe');
          end();
        };
      },
    },
  };
}

/** The starts and the stops of a recorded runtime, without its subscriptions. */
export const startsAndStops = ({ calls }: RecordedRuntime) =>
  calls.filter((call) => call === 'start' || call === 'stop');

/** How many subscriptions of a recorded runtime nobody ended. */
export const openSubscriptions = ({ calls }: RecordedRuntime) =>
  calls.filter((call) => call === 'subscribe').length -
  calls.filter((call) => call === 'unsubscribe').length;

const inputOf = (path: string) => ({ kind: 'input', type: 'textinput', uid: path, path });
const buttonOf = (handler: string) => ({
  kind: 'action',
  type: 'button',
  uid: handler,
  label: handler,
  on: { click: `handlers.${handler}` },
});
const openDialog = (dialog: string) => ({ effect: 'openDialog', dialog: `dialogs.${dialog}` });

/** An app with two pages and three dialogs. The page `customer` asks about unsaved changes. */
const appDocument = {
  formatVersion: 1,
  start: 'pages.customer',
  sources: { customer: { request: 'requests.customer', auto: true } },
  handlers: {
    rename: [{ ...openDialog('rename'), context: { name: '{{ $event.data.name }}' } }],
    about: [openDialog('about')],
    late: [openDialog('late')],
    finish: [{ effect: 'closeDialog' }],
    orders: [{ effect: 'navigate', page: 'pages.orders' }],
    greet: [{ effect: 'toast', level: 'success', text: 'Hello' }],
  },
  pages: {
    customer: {
      path: '/customer',
      title: 'Customer',
      uses: ['sources.customer'],
      draft: { from: 'sources.customer' },
      body: [inputOf('name'), ...['rename', 'about', 'late', 'orders', 'greet'].map(buttonOf)],
    },
    orders: { path: '/orders', title: 'Orders', body: [inputOf('search')] },
  },
  dialogs: {
    rename: {
      title: 'Rename {{ $dialog.name }}',
      body: [inputOf('newName'), ...['about', 'finish'].map(buttonOf)],
    },
    about: { body: [{ kind: 'display', type: 'text', uid: 'version', props: { text: 'V1' } }] },
    late: { title: 'Late', body: [{ kind: 'display', type: 'acme-widget', uid: 'late' }] },
  },
};

/**
 * Creates the runtime of an app with the widgets of the specs.
 *
 * @param options - The options that are different from the default.
 * @returns The runtime.
 */
export const appRuntime = (options: Partial<AppRuntimeOptions> = {}): AppRuntime =>
  createAppRuntime(appDocument, {
    catalog,
    name: 'crm',
    validator: noopValidators,
    requests: { customer: { readOnly: true, run: async () => ({ name: 'Ada' }) } },
    ...options,
  });
