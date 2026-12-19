import type { FormContext, WithWidget } from '@golemui/core';
import { noWidgetErrorSource, type WidgetErrorSource } from '@golemui/core/internals';
import { useMemo } from 'react';
import { ReactFormContext } from './ReactFormContext.js';
import type { WidgetErrorFallback } from './WidgetErrorBoundary.js';

export function ReactFormContextProvider({
  children,
  formContext,
  widgetErrorSource = noWidgetErrorSource,
  widgetErrorFallback,
}: {
  children: React.ReactNode;
  formContext: FormContext<React.ComponentType<WithWidget>>;
  /**
   * The errors of single widgets of the store of `formContext`. Without it, no renderer shows
   * the fallback of an error, as for widgets that render outside a form.
   */
  widgetErrorSource?: WidgetErrorSource;
  widgetErrorFallback?: WidgetErrorFallback;
}) {
  const value = useMemo(
    () => ({ formContext, widgetErrorSource, widgetErrorFallback }),
    [formContext, widgetErrorSource, widgetErrorFallback],
  );

  return <ReactFormContext.Provider value={value}>{children}</ReactFormContext.Provider>;
}
