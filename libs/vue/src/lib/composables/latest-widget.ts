import { type FormWidget } from '@golemui/core';
import { inject, type InjectionKey, provide, type Ref } from 'vue';

const latestWidgetKey: InjectionKey<Readonly<Ref<FormWidget<string>>>> = Symbol(
  '@golemui/vue:latestWidget',
);

/**
 * Gives the widget that `WidgetRenderer` shows to the composables of its component. A new
 * definition can give a widget that keeps its component a new object, and the composables read
 * it from here.
 *
 * @param widget - The widget prop of `WidgetRenderer`.
 */
export function provideLatestWidget(widget: Readonly<Ref<FormWidget<string>>>): void {
  provide(latestWidgetKey, widget);
}

/**
 * The latest object of a widget, for its events and its store paths.
 *
 * @param widget - The widget that the component got when it was set up.
 * @returns A function that returns the widget that `WidgetRenderer` shows now when it has the
 * same uid, else `widget`.
 */
export function useLatestWidget<F extends FormWidget<string>>(widget: F): () => F {
  const latest = inject(latestWidgetKey, null);
  return () => {
    const current = latest?.value;
    return current !== undefined && current.uid === widget.uid ? (current as F) : widget;
  };
}
