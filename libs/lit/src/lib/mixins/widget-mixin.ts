import { type FormWidget, errorCodes } from '@golemui/core';
import { toDomId } from '@golemui/core/internals';
import { consume } from '@lit/context';
import { type LitElement, notEqual, type PropertyDeclaration } from 'lit';
import { property } from 'lit/decorators.js';
import { keyed } from 'lit/directives/keyed.js';
import { html as staticHtml, unsafeStatic } from 'lit/static-html.js';
import { BaseWidgetAdapter } from '../adapters/base-widget.adapter';
import { formContext, type LitFormContext } from '../context/form.context';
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

    @property({ type: Object }) widget!: FormWidget<string> | undefined;

    // A widget whose component is not preloaded loads it, and its element takes the place of this
    // one in the DOM. The parent still renders this element, so this element hands each new widget
    // object to that element. Undefined on the preloaded path, where this element renders the
    // element of the widget inside itself.
    private loaded: { identity: string; element: WidgetHost } | undefined;
    // The identity of the widget whose component loads, undefined when no load runs.
    private loadingIdentity: string | undefined;
    // Counts the loads, so a load that a newer one replaced shows nothing.
    private loadRun = 0;
    // The identity of the widget that the preloaded path rendered last.
    private renderedIdentity: string | undefined;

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
      if (this.loadingIdentity !== undefined) {
        // The load that runs hands over the widget of its end.
        if (identity !== this.loadingIdentity) {
          this.loadWidgetComponent();
        }
        return;
      }
      if (this.loaded) {
        if (identity === this.loaded.identity) {
          handOver(this.loaded.element, widget);
        } else {
          this.loadWidgetComponent();
        }
        return;
      }
      // The preloaded path. A widget with another identity gets a new element in the render.
      if (!this.resolvePreloadedTag()) {
        if (this.isConnected) {
          this.loadWidgetComponent();
        }
        return;
      }
      if (identity === this.renderedIdentity) {
        const shown = this.firstElementChild as WidgetHost | null;
        if (shown) {
          handOver(shown, widget);
        }
      }
    }

    override createRenderRoot() {
      return this;
    }

    override connectedCallback() {
      super.connectedCallback?.();
      if (this.resolvePreloadedTag()) {
        // On the preloaded path this element stays in the DOM as the widget's parent,
        // so it must not become a flex or grid item of the surrounding layout.
        // The CSSOM write passes a strict `style-src` CSP, a `style` attribute does not.
        // The server DOM shim has no CSSOM, so the attribute is only emitted there.
        if (this.style) {
          this.style.display = 'contents';
        } else {
          this.setAttribute('style', 'display:contents');
        }
      } else {
        this.loadWidgetComponent();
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

    private async loadWidgetComponent() {
      const widget = this.widget;
      if (!widget) return;
      const run = ++this.loadRun;
      const identity = widgetIdentity(widget);
      this.loadingIdentity = identity;
      // A new config gives the form context a new store while the load runs. The error belongs to
      // the store of this widget.
      // Without a form context, the load fails inside the `try` and is only logged.
      const store = this.formContext?.store;

      try {
        const component = await this.formContext.widgetRegistry.loadWidget(widget.type!);
        if (run !== this.loadRun) {
          return;
        }
        this.loadingIdentity = undefined;
        const element: WidgetHost = new component();

        // The widget of now: the parent can give a new object with the same identity while the
        // component loads.
        const current = this.widget ?? widget;
        element.widget = current;
        element.id = this.hostId(current);

        // The element of the widget of before, or this element the first time.
        (this.loaded?.element ?? this).replaceWith(element);
        this.loaded = { identity, element };
      } catch (err) {
        if (run !== this.loadRun) {
          return;
        }
        this.loadingIdentity = undefined;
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
      }
    }

    /** The id of the widget's element, scoped to its form like every id inside it. */
    private hostId(widget: FormWidget<string>): string {
      return `host-${toDomId(this.formContext?.formName, widget.uid as string)}`;
    }

    override render() {
      const tag = this.resolvePreloadedTag();
      if (!tag || !this.widget) {
        return null;
      }
      const staticTag = staticTagFor(tag);
      const identity = widgetIdentity(this.widget);
      this.renderedIdentity = identity;
      return keyed(
        identity,
        staticHtml`<${staticTag} id=${this.hostId(this.widget)} .widget=${this.widget}></${staticTag}>`,
      );
    }
  }

  return WidgetElement as unknown as T & (new (...args: any[]) => LitElement);
};
