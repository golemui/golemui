import { type FormWidget, type WithWidget, errorCodes } from '@golemui/core';
import { memo, useEffect, useState } from 'react';
import WidgetErrorBoundary from './WidgetErrorBoundary';
import { useReactFormContext } from './ReactFormContext';

type Props = {
  widget: FormWidget<string>;
};

type WidgetComponent = React.ComponentType<WithWidget>;

/** A component that a load gave, with the widget type that it was loaded for. */
type LoadedComponent = { type: string; component: WidgetComponent };

// Repeater rows and layout children arrive from the store with their row indexes already applied to `uid` and `path`, so the renderer takes the widget as it is
function WidgetRenderer(props: Props) {
  const { formContext, widgetErrorFallback } = useReactFormContext();
  const { widgetRegistry, store } = formContext;
  const { type } = props.widget;
  const [loaded, setLoaded] = useState<LoadedComponent | null>(null);

  // Read synchronously so the very first render already shows the widget. A server render
  // never runs effects and cannot await the dynamic import.
  const preloadedComponent = widgetRegistry.getIfLoaded(type) ?? null;

  useEffect(() => {
    if (widgetRegistry.getIfLoaded(type)) {
      return;
    }
    // One flag for each run. A run ends when the widget gets another type and at the unmount.
    let isCurrentRun = true;
    const loadComponent = async () => {
      let component: WidgetComponent;
      try {
        component = await widgetRegistry.loadWidget(type);
      } catch {
        // The form does not show the widget with this type any more, so the failed load is not
        // an error of the form.
        if (!isCurrentRun) {
          return;
        }
        const code = errorCodes.widgetCouldNotBeLoaded;
        store.dispatch({
          type: 'SET_FORM_HEALTH',
          payload: {
            formHealth: {
              status: 'errored',
              message: `[${code}] Widget "${type}" could not be loaded`,
              code,
            },
          },
        });
        return;
      }
      if (isCurrentRun) {
        setLoaded((current) =>
          current?.type === type && current.component === component ? current : { type, component },
        );
      }
    };

    loadComponent();
    return () => {
      isCurrentRun = false;
    };
  }, [type, widgetRegistry, store]);

  // A component that was loaded for another type is never rendered with this widget.
  const Component = preloadedComponent ?? (loaded?.type === type ? loaded.component : null);
  if (!Component) {
    return null;
  }

  // An input with another path starts as a new input in the store. The key gives it a new
  // component too, so no state of the component stays from the path before.
  const componentKey = props.widget.kind === 'input' ? props.widget.path : undefined;

  return (
    <WidgetErrorBoundary widget={props.widget} fallback={widgetErrorFallback}>
      <Component key={componentKey} widget={props.widget} />
    </WidgetErrorBoundary>
  );
}

/**
 * Renders the component of one widget. A layout or a repeater renders one for each of its
 * children or rows.
 *
 * It is a memo component: when its parent renders, it renders again only for a new `widget`
 * object. The form gives a widget a new object only when a new definition changes that widget.
 * So a widget component reads each value that can change from its widget hook, and not from a
 * value that its parent sets while the parent renders.
 *
 * An input that keeps its uid and its type and gets another path gets a new component.
 *
 * @example
 * ```tsx
 * const { children } = useLayoutWidget(widget);
 * return children.map((child) => <WidgetRenderer key={child.uid} widget={child} />);
 * ```
 */
export default memo(WidgetRenderer);
