import { type RefObject, useRef } from 'react';

/**
 * Gives a ref that holds the widget object of the last render of a widget component.
 *
 * The functions that a widget hook returns read the widget through this ref. So they stay the same
 * functions for the life of the component, and they act on the widget of the current definition.
 * A new definition can give a widget that stays a new object, for example with another event
 * name. A component that added one of the functions to a DOM listener one time then sends the new
 * event name.
 *
 * @param widget - The widget prop of the component.
 * @returns A ref whose `current` is the widget of the last render.
 *
 * @example
 * ```ts
 * const latestWidget = useLatestWidget(widget);
 * const onClick = useCallback(() => {
 *   formContext.emitEvent('click', latestWidget.current);
 * }, [latestWidget, formContext]);
 * ```
 */
export function useLatestWidget<Widget>(widget: Widget): RefObject<Widget> {
  const latestWidget = useRef(widget);
  // Written while rendering, so a function that runs in an effect of the same commit reads the
  // widget of this render.
  latestWidget.current = widget;
  return latestWidget;
}
