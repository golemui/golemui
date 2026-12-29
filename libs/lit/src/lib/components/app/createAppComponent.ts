import {
  type AppRootParts,
  type AppTexts,
  type AppViewSource,
  type AppViewState,
  type AppViewSurface,
  connectAppRoot,
  createAppFormConfig,
  createAppViewSource,
  dialogTitleId,
  type GuiAppRuntime,
  leaveTitleId,
  loadSurfaceWidgets,
  type PageErrorContent,
  pageErrorContent,
  type WidgetLoad,
  widgetErrorContent,
} from '@golemui/apps/internals';
import type { AppHealth, AppRuntimeView, AppSurfaceView } from '@golemui/apps/runtime';
import { type FormEvent, getDirectionFromLanguage, type WithWidget } from '@golemui/core';
import type { WidgetSetDefinition, WidgetSetFormBundle } from '@golemui/core/internals';
import { html, LitElement, nothing, type PropertyValues } from 'lit';
import { keyed } from 'lit/directives/keyed.js';
import type { Type } from '../../utils/type.js';
import type { FormHealthBoundary } from '../form/form-health-boundary.js';
import type { LitItemRenderer } from '../item-renderers/item-renderer.js';
import type { WidgetErrorFallback } from '../widget/widget-error-fallback.js';
import './app-form.element.js';
import { defaultErrorView, defaultWidgetErrorView } from './default-error-views.js';

/**
 * Draws what the user sees for a page or dialog that has an error. The form stays in the document
 * beside it, so the typed text is there again when the error ends.
 *
 * @param health - The health of the page. With no `code`, or with a code from 1000, the `message`
 * is the one that the host gave to `setError`. With a smaller code it is for a developer.
 * @returns What Lit renders before the form. When the function throws, the element shows its own
 * box. When it draws nothing, the user sees no reason why the page is hidden or does not react.
 *
 * @example
 * const errorView: AppErrorView = (health) =>
 *   html`<my-alert>
 *     ${(health.code ?? 1000) >= 1000 ? health.message : 'Please try later.'}
 *   </my-alert>`;
 */
export type AppErrorView = (health: AppHealth) => unknown;

/** Draws what the user sees in the place of one widget that has an error. */
export type WidgetErrorView = WidgetErrorFallback;

/**
 * What the component needs of a widget set: its widgets, and the parts that draw with them.
 *
 * Each of the two dialogs has a native `<dialog>` with the `titleId` in `aria-labelledby`. The
 * component finds it by this id, and closes it when the runtime closes the dialog.
 */
export type AppWidgetSet = WidgetSetDefinition<Type<WithWidget>, any> &
  AppRootParts & {
    /**
     * Draws an open modal dialog with a title.
     *
     * @param options - `titleId` is the DOM id for the element of the title. `onClose` runs when
     * the user closed the dialog, for example with Escape. It can also run after the component
     * closed the dialog, and then it does nothing.
     */
    dialog(options: { titleId: string; title: string; content: unknown; onClose(): void }): unknown;
    /**
     * Draws the question about unsaved changes as an open alert dialog, with the first focus on the
     * button that keeps the page.
     *
     * @param options - `titleId` is the DOM id for the element of the title. `onAnswer` runs when
     * the user answers. Escape is the answer `stay`. As `onClose`, it can also run later.
     */
    leaveDialog(options: {
      titleId: string;
      texts: AppTexts;
      onAnswer(answer: 'leave' | 'stay'): void;
    }): unknown;
  };

/**
 * The element of a class that {@link createAppComponent} makes.
 *
 * @typeParam Dependencies - The services that the widgets of the widget set read.
 */
export interface AppElement<Dependencies extends object = object> extends LitElement {
  /**
   * The runtime to show. The element starts it when it is in the document, and stops it when it
   * leaves the document or gets another runtime. With `undefined` the element is empty. Give one
   * runtime to one element at a time.
   *
   * With the runtime of an app, the element also shows the open dialog, the question about unsaved
   * changes and the messages for the user. It writes the title of the page into the title of the
   * document. A host that shows the messages or the title itself gives `onToast` or `onTitle` to
   * the runtime.
   */
  runtime: GuiAppRuntime | undefined;
  /**
   * The code of the own widgets of the host, by widget type. A type that the widget set has too
   * gets the widget of the host. Set it before the runtime or together with it: a page with a type
   * that has no loader shows the error of the page.
   */
  customWidgetLoaders: { [type: string]: () => Promise<Type<WithWidget>> } | undefined;
  /** The views of list items, by the name that a widget has in `itemRenderer`. */
  itemRenderers: { [name: string]: LitItemRenderer<any> } | undefined;
  /** The services that the widgets read, such as a Markdown parser. */
  dependencies: Dependencies | undefined;
  /** Replaces the text for the user in the place of a page that has an error. */
  errorView: AppErrorView | undefined;
  /** Replaces the text for the user in the place of one widget that has an error. */
  widgetErrorView: WidgetErrorView | undefined;
}

/** The class that {@link createAppComponent} makes. It has no tag. */
export type AppElementClass<Dependencies extends object = object> =
  new () => AppElement<Dependencies>;

// The element draws the error view itself, beside the form. With the default view of the form, the
// user would see two of them.
const formOnly: FormHealthBoundary = ({ form }) => form;

/** The load of the widgets of a page or dialog, and the end of the wait for it while one runs. */
type RunningLoad = { readonly load: WidgetLoad; endWait?: () => void };

/**
 * Makes the class of an element that shows a running app or a running page body with the widgets of
 * one widget set. The package of the widget set registers it with its own tag.
 *
 * The host creates the runtime, and the element only shows it: it draws the page and the dialogs,
 * starts the runtime and stops it. The element has no shadow root, and it sends no event of its
 * own.
 *
 * @typeParam Dependencies - The services that the widgets of the widget set read.
 * @param widgetSet - The widgets of the widget set, and the parts that draw with them.
 * @returns The class. It has no tag.
 *
 * @example
 * export class MyAppElement extends createAppComponent<MyDependencies>({
 *   widgetLoaders,
 *   validators,
 *   ...appParts,
 * }) {}
 * safeDefine('my-app', MyAppElement);
 */
export function createAppComponent<Dependencies extends object = object>(
  widgetSet: AppWidgetSet,
): AppElementClass<Dependencies> {
  class WidgetSetApp extends LitElement implements AppElement<Dependencies> {
    static override properties = {
      runtime: { attribute: false },
      customWidgetLoaders: { attribute: false },
      itemRenderers: { attribute: false },
      dependencies: { attribute: false },
      errorView: { attribute: false },
      widgetErrorView: { attribute: false },
    };

    // `static properties` declares the reactive properties. A class field would hide their
    // accessors, so these lines only add the types.
    declare runtime: GuiAppRuntime | undefined;
    declare customWidgetLoaders: AppElement['customWidgetLoaders'];
    declare itemRenderers: AppElement['itemRenderers'];
    declare dependencies: Dependencies | undefined;
    declare errorView: AppErrorView | undefined;
    declare widgetErrorView: WidgetErrorView | undefined;

    private source: AppViewSource | undefined;
    // What the render draws. `willUpdate` sets these three.
    private state: AppViewState | undefined;
    private form!: WidgetSetFormBundle;
    private widgetErrorFallback!: WidgetErrorFallback;

    private readonly formConfigOf = createAppFormConfig(widgetSet);
    private readonly loads = new Map<string, RunningLoad>();
    // The runtime that the element started, or tried to start, and the end of it.
    private startedRuntime: GuiAppRuntime | undefined;
    private endRuntime: (() => void) | undefined;
    /** How often the element came into the document. */
    private connectionCount = 0;
    /** What the last draw found: an open dialog or question, and an app that nobody sees. */
    private hasDialog = false;
    private isAppHidden = false;
    private visibility: ResizeObserver | undefined;

    static override get observedAttributes() {
      return [...super.observedAttributes, 'class'];
    }

    override createRenderRoot() {
      return this;
    }

    // A template with `class=${value}` writes the complete attribute at each change of the value.
    override attributeChangedCallback(name: string, before: string | null, value: string | null) {
      super.attributeChangedCallback(name, before, value);
      if (name === 'class') {
        this.addRootClass();
      }
    }

    override connectedCallback() {
      super.connectedCallback();
      this.connectionCount += 1;
      this.addRootClass();
      if (this.hasUpdated) {
        // The element comes back. The runtime can have another page now, and `updated` starts it.
        this.requestUpdate();
      }
    }

    override disconnectedCallback() {
      super.disconnectedCallback();
      this.stopRuntime();
      this.endVisibility();
      for (const running of this.loads.values()) {
        running.endWait?.();
        running.endWait = undefined;
      }
    }

    // A server render calls `willUpdate` and `render`, and never `updated`. So nothing here starts
    // or loads anything.
    override willUpdate(changed: PropertyValues) {
      super.willUpdate(changed);
      const { runtime } = this;
      // A host can set another runtime and the old one again before one update. The source of the
      // old one still has the subscription then.
      if (changed.has('runtime') && (!runtime || runtime !== this.startedRuntime)) {
        this.stopRuntime();
        this.source = runtime && createAppViewSource(runtime);
      }
      const textsBefore = this.state?.texts;
      this.state = this.source?.getState();
      this.form = this.formConfigOf(this, runtime?.view.localization);
      this.findLoads();

      const texts = this.state?.texts;
      if (changed.has('widgetErrorView') || texts !== textsBefore) {
        this.widgetErrorFallback =
          this.widgetErrorView ??
          ((error, widget) =>
            texts && defaultWidgetErrorView(widgetErrorContent(error, widget, texts)));
      }
    }

    // The start comes after the first draw, and it does not wait for the code of the widgets. So
    // the element is in the document, and the page itself can come later.
    override updated(changed: PropertyValues) {
      super.updated(changed);
      if (this.isConnected) {
        this.waitForLoads();
        this.startRuntime();
        this.followVisibility();
      }
    }

    /**
     * A modal dialog makes the rest of the web page inert, also when nobody sees the dialog. So a
     * dialog of an app in a hidden part of the web page waits until the app is visible.
     */
    private followVisibility() {
      if (!this.hasDialog) {
        this.endVisibility();
      } else if (!this.visibility && typeof ResizeObserver !== 'undefined') {
        this.visibility = new ResizeObserver(() => {
          if (isHidden(this) !== this.isAppHidden) {
            this.requestUpdate();
          }
        });
        this.visibility.observe(boxOf(this) ?? this);
      }
    }

    private endVisibility() {
      this.visibility?.disconnect();
      this.visibility = undefined;
    }

    private addRootClass() {
      // `add` also writes the attribute when the class is there. Without the check this never ends.
      if (!this.classList.contains('gui-app')) {
        this.classList.add('gui-app');
      }
    }

    private startRuntime() {
      const { runtime, source } = this;
      if (!runtime || !source || runtime === this.startedRuntime) {
        return;
      }
      // Set before the start, so that a start that throws does not run again at each update.
      this.startedRuntime = runtime;
      const endUpdates = source.subscribe(() => this.requestUpdate());
      if (source.getState() !== this.state) {
        // The draw itself changed something before the subscription.
        this.requestUpdate();
      }
      try {
        const endRoot = connectAppRoot(this, runtime, widgetSet);
        const endRuntime = () => {
          endUpdates();
          endRoot();
        };
        if (this.startedRuntime === runtime) {
          this.endRuntime = endRuntime;
        } else {
          // A callback of the host removed the element during the start.
          endRuntime();
        }
      } catch (error) {
        endUpdates();
        throw error;
      }
    }

    private stopRuntime() {
      const { endRuntime } = this;
      this.startedRuntime = undefined;
      this.endRuntime = undefined;
      endRuntime?.();
    }

    /**
     * Keeps one load for the page and one for the dialog, and ends the load of each one that is
     * gone. New loaders of the host start no new load: with a loader that is new at each render,
     * the page would never appear.
     */
    private findLoads() {
      const surfaces = this.state?.surfaces ?? [];
      for (const [key, running] of this.loads) {
        if (!surfaces.some((surface) => surface.key === key)) {
          running.endWait?.();
          this.loads.delete(key);
        }
      }
      const { widgetLoaders } = this.form.initConfig;
      for (const { key, view } of surfaces) {
        if (!this.loads.has(key)) {
          this.loads.set(key, { load: loadSurfaceWidgets(view, widgetLoaders) });
        }
      }
    }

    private waitForLoads() {
      for (const running of this.loads.values()) {
        if (!running.load.ready && !running.endWait) {
          running.endWait = running.load.whenReady(() => this.requestUpdate());
        }
      }
    }

    override render() {
      const { state, runtime } = this;
      if (!state || !runtime) {
        return nothing;
      }
      const { view } = runtime;
      const direction = directionOf(view);
      const page = state.surfaces.find((surface) => surface.view.kind === 'page');
      const pagePart = page && keyed(page.key, this.renderSurface(page, state.texts, view));
      const messagesPart = keyed(
        runtime,
        html`<div class="gui-app-messages" dir=${direction}></div>`,
      );
      // One template around all parts. Without it, a new key of the page also removes the elements
      // after the page that Lit does not know, such as the one for the announcement.
      return html`${pagePart}${this.renderDialogs(state, view, direction)}${messagesPart}`;
    }

    private renderDialogs(
      { surfaces, leaveQuestion, texts }: AppViewState,
      runtime: AppRuntimeView,
      direction: ReturnType<typeof directionOf>,
    ) {
      const page = surfaces.find(({ view }) => view.kind === 'page');
      const dialog = surfaces.find(({ view }) => view.kind === 'dialog');
      const dialogPart = dialog && this.renderDialog(dialog, texts, runtime);
      const questionPart =
        page && leaveQuestion && this.renderQuestion(page, leaveQuestion, texts, runtime);
      this.hasDialog = Boolean(dialogPart || questionPart);
      this.isAppHidden = this.hasDialog && this.isConnected && isHidden(this);
      if (!this.hasDialog || this.isAppHidden) {
        return nothing;
      }
      // A native dialog that leaves the document is not modal any more. So the dialogs are drawn
      // again after the element comes back.
      return keyed(
        this.connectionCount,
        html`<div class="gui-app-dialogs" dir=${direction}>${dialogPart}${questionPart}</div>`,
      );
    }

    private renderDialog({ key, view }: AppViewSurface, texts: AppTexts, runtime: AppRuntimeView) {
      return keyed(
        key,
        widgetSet.dialog({
          titleId: dialogTitleId(view),
          // A dialog needs a name for a screen reader.
          title: view.title?.trim() ? view.title : view.id,
          content: this.renderSurface({ key, view }, texts, runtime),
          onClose: () => {
            // The runtime can have closed this dialog, and another one can be open already.
            if (runtime.surfaces().some(({ store }) => store === view.store)) {
              runtime.closeDialog();
            }
          },
        }),
      );
    }

    private renderQuestion(
      page: AppViewSurface,
      question: NonNullable<AppViewState['leaveQuestion']>,
      texts: AppTexts,
      runtime: AppRuntimeView,
    ) {
      return keyed(
        question,
        widgetSet.leaveDialog({
          titleId: leaveTitleId(page.view),
          texts,
          onAnswer: (answer) => {
            // A question that the runtime ended has no answer any more.
            if (runtime.leaveQuestion() === question) {
              runtime.answerLeave(answer);
            }
          },
        }),
      );
    }

    private renderSurface({ key, view }: AppViewSurface, texts: AppTexts, runtime: AppRuntimeView) {
      const error = pageErrorContent(view.health, texts);
      const errorView = error && this.renderError(view.health, error);
      const surface = this.loads.get(key)?.load.ready
        ? html`<div
            class="gui-app-surface"
            data-kind=${view.kind}
            ?hidden=${error?.page === 'hidden'}
            ?inert=${error?.page === 'inert'}
          >
            ${this.renderForm(view, runtime)}
          </div>`
        : nothing;
      return html`${errorView}${error && this.renderCloseButton(view, texts, runtime)}${surface}`;
    }

    // The widgets of a dialog with an error cannot close it, and a phone has no key Escape.
    private renderCloseButton(view: AppSurfaceView, texts: AppTexts, runtime: AppRuntimeView) {
      return view.kind === 'dialog'
        ? html`<button type="button" class="gui-app-close" @click=${() => runtime.closeDialog()}>
            ${texts.close}
          </button>`
        : nothing;
    }

    // A view of the host that throws would end the update, and then the element never starts the
    // runtime or never shows that the page has an error.
    private renderError(health: AppHealth, content: PageErrorContent) {
      if (this.errorView) {
        try {
          return this.errorView(health);
        } catch (error) {
          console.error(error);
        }
      }
      return defaultErrorView(content, this.runtime?.view.localization?.lang);
    }

    // The runtime gets the event and the submit. It reads the health and the errors of the widgets
    // from the store.
    private renderForm({ key, store }: AppSurfaceView, runtime: AppRuntimeView) {
      return html`<gui-app-form
        .config=${this.form.initConfig}
        .validators=${this.form.validators}
        .startedStore=${store}
        .formOnlyWithSubmit=${true}
        .formHealthBoundary=${formOnly}
        .widgetErrorFallback=${this.widgetErrorFallback}
        @formEvent=${ofThisForm((event: CustomEvent<FormEvent>) =>
          runtime.handleFormEvent(key, event.detail),
        )}
        @formSubmit=${ofThisForm(() => runtime.handleFormSubmit(key))}
        @formHealth=${ofThisForm()}
        @widgetErrors=${ofThisForm()}
      ></gui-app-form>`;
    }
  }

  // The start comes after the draw on purpose, and it can change the page at once. The development
  // version of Lit warns about each such update.
  WidgetSetApp.disableWarning?.('change-in-update');
  return WidgetSetApp;
}

/** Gives the element, or its next parent when the element itself has no box. */
function boxOf(element: Element): Element | null {
  let box: Element | null = element;
  while (box && getComputedStyle(box).display === 'contents') {
    box = box.parentElement;
  }
  return box;
}

/** An older browser does not know `checkVisibility`, and there the app counts as visible. */
const isHidden = (element: Element): boolean => boxOf(element)?.checkVisibility?.() === false;

/** The dialogs and the messages stand outside the form, so they need their own text direction. */
function directionOf({ localization }: AppRuntimeView) {
  return localization === undefined ? nothing : getDirectionFromLanguage(localization.lang);
}

/**
 * Stops an event of the form of the page, and calls the handler. An own widget can contain a form
 * component of its own, and the events of that one go on as each event of a widget does.
 */
function ofThisForm<FormElementEvent extends Event>(handle?: (event: FormElementEvent) => void) {
  return (event: FormElementEvent) => {
    if (event.target === event.currentTarget) {
      event.stopPropagation();
      handle?.(event);
    }
  };
}
