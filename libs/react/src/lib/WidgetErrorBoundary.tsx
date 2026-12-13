import type { FormWidget } from '@golemui/core';
import { Component, type ErrorInfo, type ReactNode } from 'react';

/**
 * Renders the replacement UI for a widget that threw while rendering. It renders as a component,
 * so it can call hooks. As in a component, it must call the same hooks in each render, also after
 * the host passes another function. When the host changes between fallbacks that call different
 * hooks, each fallback calls its hooks in a component of its own, for example
 * `(error, widget) => <DetailedFallback error={error} widget={widget} />`.
 *
 * The form also renders it in the place of a widget whose error leaves it without computed
 * values. For such a widget, `error.message` is the message of the `WidgetError`, and
 * `error.cause` is the `WidgetError`.
 *
 * Every host renders its own element types, so a host without a DOM (a terminal or native
 * renderer) has to supply one. Pass it through the `widgetErrorFallback` prop of
 * `FormComponent` or through the options of `createFormComponent`.
 *
 * @example
 * const nativeWidgetErrorFallback: WidgetErrorFallback = (error, widget) => (
 *   <Text>
 *     {widget.type}[{widget.uid}] failed with: {error.message}
 *   </Text>
 * );
 */
export type WidgetErrorFallback = (error: Error, widget: FormWidget<string>) => ReactNode;

/**
 * Calls a fallback inside a component of its own, so the hooks that the fallback calls are hooks
 * of this component. A class component cannot call hooks, and a function component must call the
 * same hooks in each render, also when the fallback goes away.
 *
 * @param props - `fallback`: the fallback to render. `error` and `widget`: its arguments.
 * @returns What the fallback returns.
 */
export function WidgetErrorFallbackView({
  fallback,
  error,
  widget,
}: {
  fallback: WidgetErrorFallback;
  error: Error;
  widget: FormWidget<string>;
}): ReactNode {
  return fallback(error, widget);
}

interface Props {
  children: ReactNode;
  widget: FormWidget<string, any>;
  /** Replacement UI for a widget that threw. Defaults to {@link DefaultWidgetErrorFallback}, which renders DOM elements. */
  fallback?: WidgetErrorFallback;
}

interface State {
  error: Error | null;
  /** The widget object of the last render. A new object clears the error. */
  widget: FormWidget<string, any>;
}

export default class WidgetErrorBoundary extends Component<Props, State> {
  public state: State = { error: null, widget: this.props.widget };

  public static getDerivedStateFromError(error: Error): Partial<State> {
    // Update state so the next render will show the fallback UI.
    return { error };
  }

  public static getDerivedStateFromProps(props: Props, state: State): Partial<State> | null {
    if (props.widget === state.widget) {
      return null;
    }
    // A widget gets a new object only when a new definition changes it, also in a repeater row.
    // So the widget renders one more time, and it can render with no error now.
    return { error: null, widget: props.widget };
  }

  public componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    console.error('Uncaught error:', error, errorInfo);
  }

  public render() {
    const { error } = this.state;
    const { children, widget, fallback } = this.props;

    if (error) {
      return (
        <WidgetErrorFallbackView
          fallback={fallback ?? DefaultWidgetErrorFallback}
          error={error}
          widget={widget}
        />
      );
    }

    return children;
  }
}

/**
 * Default replacement UI for a widget that threw, and for a widget with an error and no computed
 * values. Renders DOM elements, so a host without a DOM must pass its own. It calls no hooks, so a
 * host can set or remove its own fallback while this one is shown.
 */
export const DefaultWidgetErrorFallback: WidgetErrorFallback = (error, widget) => {
  return (
    <div
      className="gui-widget-error"
      role="alert"
      style={{ border: '1px solid red', padding: '4px' }}
    >
      {/* One text in `code`, so the server markup has no comment between the type and the uid. */}
      Component <code style={{ fontWeight: 'bold' }}>{`${widget.type}[${widget.uid}]`}</code> failed
      with:
      <p style={{ color: 'red', marginTop: '4px' }}>
        {/* Each JavaScript engine writes its own message for a TypeError, so the browser can get
            another message than the server for the same error. */}
        <code suppressHydrationWarning>{error.message}</code>
      </p>
    </div>
  );
};
