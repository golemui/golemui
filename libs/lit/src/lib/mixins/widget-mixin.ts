import { type FormWidget, type WidgetError, errorCodes, formHealth } from '@golemui/core';
import {
  errorOfWidgetError,
  noWidgetErrorSource,
  toDomId,
  type WidgetErrorSource,
} from '@golemui/core/internals';
import { consume } from '@lit/context';
import { type LitElement, notEqual, type PropertyDeclaration, type PropertyValues } from 'lit';
import { property, state } from 'lit/decorators.js';
import { keyed } from 'lit/directives/keyed.js';
import { html as staticHtml, unsafeStatic } from 'lit/static-html.js';
import { filter, skip, take } from 'rxjs';
import { BaseWidgetAdapter } from '../adapters/base-widget.adapter.js';
import {
  defaultWidgetErrorFallback,
  type WidgetErrorFallback,
} from '../components/widget/widget-error-fallback.js';
import { formContext, type LitFormContext } from '../context/form.context.js';
import { widgetErrorFallbackContext } from '../context/widget-error-fallback.context.js';
import { tagNameOf } from '@golemui/lit-utils';

// Static template identity is derived from the strings, so one value per tag is enough.
const staticTagCache = new Map<string, ReturnType<typeof unsafeStatic>>();

const staticTagFor = (tag: string) => {
  let staticTag = staticTagCache.get(tag);
  if (!staticTag) {
    staticTag = unsafeStatic(tag);
    staticTagCache.set(tag, staticTag);
  }
  return staticTag;
};

/**
 * What makes a widget another widget: its uid and its type, and the path of an input. A widget
 * with another identity gets a new element, so no state of the element of before stays. An input
 * with another path starts as a new input in the store.
 *
 * @param widget - The widget.
 * @returns A text that is the same for two widgets with the same identity.
 */
export function widgetIdentity(widget: FormWidget<string>): string {
  return JSON.stringify(
    widget.kind === 'input' ? [widget.uid, widget.type, widget.path] : [widget.uid, widget.type],
  );
}

/** The element that shows a widget. */
type WidgetHost = HTMLElement & { widget?: FormWidget<string>; adapter?: unknown };

type FormStore = LitFormContext<any>['store'];

/** The store that the form had when a load started, and if the host started it. */
type StoreOfLoad = { store: FormStore | undefined; isStartedByHost: boolean };

/** The class that a `gui-widget` loaded for one widget, and the store of that widget. */
type LoadedComponent = {
  identity: string;
  component: new () => WidgetHost;
  storeOfLoad: StoreOfLoad;
};

/**
 * Gives the element of a widget the widget object that the parent gives now, and the adapter of
 * that element too. The element renders nothing for it: the store change that gave the new object
 * renders the element through its adapter.
 */
function handOver(element: WidgetHost, widget: FormWidget<string>) {
  element.widget = widget;
  if (element.adapter instanceof BaseWidgetAdapter) {
    element.adapter.widgetChanged(widget);
  }
}

export const WidgetMixin = <T extends new (...args: any[]) => LitElement>(superClass: T) => {
  class WidgetElement extends superClass {
    @consume({ context: formContext })
    @property({ attribute: false })
    formContext!: LitFormContext<any>;

    @consume({ context: widgetErrorFallbackContext, subscribe: true })
    @state()
    private widgetErrorFallback: WidgetErrorFallback | undefined;

    @property({ type: Object }) widget!: FormWidget<string> | undefined;

    // The class that this element loaded for a widget whose component is not preloaded. This
    // element makes the element of the widget from it.
    private loadedComponent: LoadedComponent | undefined;
    // The element made from `loadedComponent`. This element renders it. Undefined on the preloaded
    // path, where the template of the render makes the element.
    private loaded: { identity: string; element: WidgetHost } | undefined;
    // The identity of the widget whose component loads, undefined when no load runs.
    private loadingIdentity: string | undefined;
    // Counts the loads, so a load that a newer one replaced shows nothing.
    private loadRun = 0;
    // The identity of the widget whose last load failed. A new object of that widget does not load
    // again: the load runs again when the form health changes to ok.
    private failedIdentity: string | undefined;
    private stopLoadAfterHealthOk: (() => void) | undefined;
    // The identity of the widget whose element the last render showed.
    private renderedIdentity: string | undefined;
    // The error that the last render showed the fallback for, undefined when it showed none.
    private renderedError: WidgetError | undefined;
    private errorListener: { uid: string; source: WidgetErrorSource; stop: () => void } | undefined;

    // Lit calls this from the property setter, during the render of the parent. The new widget
    // object reaches the element of the widget at once, so its next update reads it: the element
    // can have an update that waits already, for the store change that gave the new object.
    override requestUpdate(
      name?: PropertyKey,
      oldValue?: unknown,
      options?: PropertyDeclaration,
      useNewValue?: boolean,
      newValue?: unknown,
    ): void {
      super.requestUpdate(name, oldValue, options, useNewValue, newValue);
      if (name !== 'widget' || oldValue === undefined) {
        // The first widget is shown by `connectedCallback`.
        return;
      }
      const value = (useNewValue ? newValue : this.widget) as FormWidget<string> | undefined;
      if (value && (options?.hasChanged ?? notEqual)(value, oldValue)) {
        this.widgetChanged(value);
      }
    }

    private widgetChanged(widget: FormWidget<string>) {
      const identity = widgetIdentity(widget);
      if (identity === this.loadingIdentity) {
        // The load gives the element that it makes the widget of its end. An element of this
        // widget that shows already gets the new object now.
        if (identity === this.renderedIdentity) {
          const shown = this.firstElementChild as WidgetHost | null;
          if (shown) {
            handOver(shown, widget);
          }
        }
        return;
      }
      if (identity === this.renderedIdentity) {
        this.stopLoad();
        const shown = this.firstElementChild as WidgetHost | null;
        if (shown) {
          handOver(shown, widget);
        }
        return;
      }
      // A widget with another identity gets a new element in the render. A new object of a
      // widget whose load failed loads nothing.
      if (
        this.loadingIdentity !== undefined ||
        (this.isConnected && identity !== this.failedIdentity)
      ) {
        this.loadIfComponentIsMissing();
      }
    }

    // A load that runs ends without a result.
    private stopLoad() {
      if (this.loadingIdentity !== undefined) {
        this.loadRun += 1;
        this.loadingIdentity = undefined;
      }
    }

    override createRenderRoot() {
      return this;
    }

    override connectedCallback() {
      super.connectedCallback?.();
      // This element stays as the parent of the element of the widget on both load paths, so it
      // must not become a flex or grid item of the surrounding layout.
      // The CSSOM write passes a strict `style-src` CSP, a `style` attribute does not.
      // The server DOM shim has no CSSOM, so the attribute is only emitted there.
      if (this.style) {
        this.style.display = 'contents';
      } else {
        this.setAttribute('style', 'display:contents');
      }
      this.listenToOwnError();
      // The error can change while the element is out of the document.
      if (this.hasUpdated && this.fallbackErrorChanged()) {
        this.requestUpdate();
      }
      if (this.loadingIdentity === undefined) {
        this.loadIfComponentIsMissing();
      }
    }

    override disconnectedCallback() {
      super.disconnectedCallback?.();
      this.errorListener?.stop();
      this.errorListener = undefined;
      // A failed load runs again on the next connect.
      this.stopLoadAfterHealthOk?.();
      this.stopLoadAfterHealthOk = undefined;
    }

    override willUpdate(changed: PropertyValues) {
      super.willUpdate?.(changed);
      this.listenToOwnError();
      const widget = this.widget;
      if (!widget) {
        return;
      }
      if (this.fallbackErrorOf(widget)) {
        // The element of the widget is made again when the widget has values again.
        this.loaded = undefined;
        return;
      }
      const identity = widgetIdentity(widget);
      if (this.loaded?.identity === identity) {
        // The render shows this element, also when its type is preloaded now.
        return;
      }
      if (this.resolvePreloadedTag()) {
        // The render makes the element from the preloaded component. A widget that gets the
        // identity of the loaded element back loads its type again, so its new object makes a new
        // element.
        this.loaded = undefined;
        this.loadedComponent = undefined;
        return;
      }
      const loadedComponent = this.loadedComponent;
      if (loadedComponent?.identity === identity) {
        this.createLoadedElement(widget, identity, loadedComponent);
      }
    }

    /**
     * Returns the tag of the widget's component when it was preloaded, undefined
     * otherwise (no widget, no form context, or the component was never preloaded).
     */
    private resolvePreloadedTag(): string | undefined {
      const type = this.widget?.type;
      if (!type) {
        return undefined;
      }
      const component = this.formContext?.widgetRegistry.getIfLoaded(type);
      if (!component) {
        return undefined;
      }
      const ctor = component as unknown as CustomElementConstructor;
      const registry = customElements as CustomElementRegistry & {
        getName?(ctor: CustomElementConstructor): string | null;
      };
      return tagNameOf(ctor) ?? registry.getName?.(ctor) ?? undefined;
    }

    private errorSource(): WidgetErrorSource {
      return this.formContext?.widgetErrorSource ?? noWidgetErrorSource;
    }

    /** @returns The error of the widget when the form has no computed values for it. */
    private fallbackErrorOf(widget: FormWidget<string>): WidgetError | undefined {
      if (widget.uid === undefined) {
        return undefined;
      }
      const error = this.errorSource().get(widget.uid);
      return error?.hasGoodUpdate === false ? error : undefined;
    }

    private fallbackErrorChanged(): boolean {
      const current = this.widget ? this.fallbackErrorOf(this.widget) : undefined;
      return current !== this.renderedError;
    }

    // One subscription for the uid of the widget. A server render has no document and removes no
    // element, so it reads the error only in the render.
    private listenToOwnError() {
      const uid = this.widget?.uid;
      const source = this.errorSource();
      if (this.errorListener?.uid === uid && this.errorListener?.source === source) {
        return;
      }
      this.errorListener?.stop();
      this.errorListener = undefined;
      if (uid === undefined || !this.isConnected || typeof document === 'undefined') {
        return;
      }
      // An error that does not change the fallback, for example one with `hasGoodUpdate: true`,
      // renders nothing.
      const stop = source.subscribe(uid, () => {
        if (this.fallbackErrorChanged()) {
          this.requestUpdate();
        }
      });
      this.errorListener = { uid, source, stop };
    }

    /** Starts a load when no component of the widget is preloaded or loaded by this element. */
    private loadIfComponentIsMissing() {
      const widget = this.widget;
      if (!widget) {
        return;
      }
      if (this.resolvePreloadedTag() || this.loadedComponent?.identity === widgetIdentity(widget)) {
        // The render has the component, so a load that runs is of no use.
        this.stopLoad();
        return;
      }
      this.loadWidgetComponent();
    }

    private async loadWidgetComponent() {
      const widget = this.widget;
      if (!widget) {
        return;
      }
      const run = ++this.loadRun;
      const identity = widgetIdentity(widget);
      this.loadingIdentity = identity;
      this.failedIdentity = undefined;
      this.stopLoadAfterHealthOk?.();
      this.stopLoadAfterHealthOk = undefined;
      // The form context can get a new store while the load runs. The error belongs to the store of
      // this widget.
      // Without a form context, the load fails inside the `try` and is only logged.
      const storeOfLoad: StoreOfLoad = {
        store: this.formContext?.store,
        isStartedByHost: this.formContext?.startedStore !== undefined,
      };

      try {
        const component = await this.formContext.widgetRegistry.loadWidget(widget.type!);
        if (run !== this.loadRun) {
          return;
        }
        this.loadingIdentity = undefined;
        // The next update makes the element, unless the widget shows the fallback.
        this.loadedComponent = {
          identity,
          component: component as unknown as new () => WidgetHost,
          storeOfLoad,
        };
        this.requestUpdate();
      } catch (err) {
        if (run !== this.loadRun) {
          return;
        }
        this.loadingIdentity = undefined;
        this.failLoad(widget, identity, storeOfLoad, err);
      }
    }

    // A constructor that throws counts as a failed load.
    private createLoadedElement(
      widget: FormWidget<string>,
      identity: string,
      loadedComponent: LoadedComponent,
    ) {
      try {
        const element = new loadedComponent.component();
        element.widget = widget;
        element.id = this.hostId(widget);
        this.loaded = { identity, element };
      } catch (err) {
        this.loadedComponent = undefined;
        this.failLoad(widget, identity, loadedComponent.storeOfLoad, err);
      }
    }

    private failLoad(
      widget: FormWidget<string>,
      identity: string,
      { store, isStartedByHost }: StoreOfLoad,
      err: unknown,
    ) {
      // A gui-widget that left the form during the load shows nothing, so its failure is not an
      // error of the form. A move in the document connects it again before the load ends. After a
      // new config the store of the load is an old store, and the failure goes into that store. The
      // host still uses a store that it started, so the failure does not go into such a store.
      if (!this.isConnected && (isStartedByHost || store === this.formContext?.store)) {
        return;
      }
      this.failedIdentity = identity;
      console.error(`Widget "${widget.type}" could not be loaded`, err);

      // The form element shows the error and dispatches the `formHealth` event of the store.
      const code = errorCodes.widgetCouldNotBeLoaded;
      store?.dispatch({
        type: 'SET_FORM_HEALTH',
        payload: {
          formHealth: {
            status: 'errored',
            message: `[${code}] Widget "${widget.type}" could not be loaded`,
            code,
          },
        },
      });
      if (store && this.isConnected) {
        this.loadAgainWhenHealthIsOk(store);
      }
    }

    // One load again for each failed load, when the health changes to ok. The first value of the
    // selector is the health of now, which the failed load just set.
    private loadAgainWhenHealthIsOk(store: FormStore) {
      this.stopLoadAfterHealthOk?.();
      const subscription = formHealth(store.state$)
        .pipe(
          skip(1),
          filter((health) => health.status === 'ok'),
          take(1),
        )
        .subscribe(() => {
          this.stopLoadAfterHealthOk = undefined;
          if (this.loadingIdentity === undefined) {
            this.loadIfComponentIsMissing();
          }
        });
      this.stopLoadAfterHealthOk = () => subscription.unsubscribe();
    }

    /** The id of the widget's element, scoped to its form like every id inside it. */
    private hostId(widget: FormWidget<string>): string {
      return `host-${toDomId(this.formContext?.formName, widget.uid as string)}`;
    }

    override render() {
      const widget = this.widget;
      this.renderedIdentity = undefined;
      this.renderedError = undefined;
      if (!widget) {
        return null;
      }
      // The form has no computed values for the widget, so its element is not made. A layout or a
      // repeater in this state renders none of its children or rows.
      const fallbackError = this.fallbackErrorOf(widget);
      if (fallbackError) {
        this.renderedError = fallbackError;
        const fallback = this.widgetErrorFallback ?? defaultWidgetErrorFallback;
        return fallback(errorOfWidgetError(fallbackError), widget);
      }
      const identity = widgetIdentity(widget);
      // A later preload of the same loader functions can make the type of the loaded element
      // preloaded. The element stays, so it keeps the focus and sends no second `load` event.
      if (this.loaded?.identity === identity) {
        this.renderedIdentity = identity;
        return this.loaded.element;
      }
      const tag = this.resolvePreloadedTag();
      if (tag) {
        const staticTag = staticTagFor(tag);
        this.renderedIdentity = identity;
        return keyed(
          identity,
          staticHtml`<${staticTag} id=${this.hostId(widget)} .widget=${widget}></${staticTag}>`,
        );
      }
      // The element of the widget of before stays while the component of a new identity loads.
      if (this.loaded) {
        this.renderedIdentity = this.loaded.identity;
        return this.loaded.element;
      }
      return null;
    }
  }

  return WidgetElement as unknown as T & (new (...args: any[]) => LitElement);
};
