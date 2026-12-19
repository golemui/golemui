import { noWidgetErrorSource, type WidgetErrorSource } from '@golemui/core/internals';
import { type Component, inject, type InjectionKey, provide, type Ref } from 'vue';
import DefaultWidgetErrorFallback from './DefaultWidgetErrorFallback.vue';
import type { WidgetErrorFallbackProps } from './FormComponent.types.js';

/** What a form gives to the renderers of its widgets for the errors of the widgets. */
export type WidgetErrorContext = {
  /** Gives the source of the current store of the form. */
  source: () => WidgetErrorSource;
  /** The `widgetErrorFallback` prop of the form. */
  fallback: Readonly<Ref<Component<WidgetErrorFallbackProps> | undefined>>;
};

const widgetErrorContextKey: InjectionKey<WidgetErrorContext> = Symbol(
  '@golemui/vue:widgetErrorContext',
);

/**
 * Gives the source of the widget errors and the fallback of a form to the renderers of its
 * widgets.
 *
 * @param context - The source of the current store, and the fallback prop of the form.
 */
export function provideWidgetErrorContext(context: WidgetErrorContext): void {
  provide(widgetErrorContextKey, context);
}

/**
 * @returns The source of the widget errors of the current store of the form, or
 *   `noWidgetErrorSource` outside a form component.
 */
export function useWidgetErrorSource(): WidgetErrorSource {
  return inject(widgetErrorContextKey, null)?.source() ?? noWidgetErrorSource;
}

/**
 * @returns A function that gives the fallback component of the form: its `widgetErrorFallback`
 *   prop, else the default fallback. Call it in a render, so that a new prop renders again.
 */
export function useWidgetErrorFallback(): () => Component<WidgetErrorFallbackProps> {
  const context = inject(widgetErrorContextKey, null);
  return () => context?.fallback.value ?? DefaultWidgetErrorFallback;
}
