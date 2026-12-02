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
    // The component of this render, and not a new read of the registry: a preload can end after
    // the render, and only a state change renders this memo component again.
    if (preloadedComponent) {
      return;
    }
    // One flag for each run. A run ends when the effect runs again, for example for another
    // type, and at the unmount.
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
  }, [type, widgetRegistry, store, preloadedComponent]);

  // A component that was loaded for another type is never rendered with this widget.
  const Component = preloadedComponent ?? (loaded?.type === type ? loaded.component : null);
  if (!Component) {
    return null;
  }

  // A widget with another uid or another type is another widget, and an input with another path
  // starts as a new input in the store. The key gives each of them a new component, also where
  // the parent renders this renderer with no key, so no state of a component stays.
  const componentKey = JSON.stringify(
    props.widget.kind === 'input'
      ? [props.widget.uid, type, props.widget.path]
      : [props.widget.uid, type],
  );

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
 * A widget that gets another uid or another type, and an input that gets another path, get a new
 * component, also when the loader gives the same component for both types.
 *
 * @param props - `widget`: the widget to render, as a layout gets it in `children` or a
 * repeater in `rows`.
 * @returns The component of the widget type inside the error boundary of the widget, or nothing
 * while the component of the type loads.
 *
 * @example
 * ```tsx
 * const { children } = useLayoutWidget(widget);
 * return children.map((child) => <WidgetRenderer key={child.uid} widget={child} />);
 * ```
 */
export default memo(WidgetRenderer);
