import type { AppHealth } from '@golemui/apps/runtime';
import { Component, type ComponentType, type ReactNode } from 'react';

/** The props of an {@link AppErrorView}. */
export interface AppErrorViewProps {
  /**
   * The health of the page. With no `code`, or with a code from 1000, the `message` is the one that
   * the host gave to `setError`. With a smaller code it is for a developer.
   */
  health: AppHealth;
}

/**
 * Draws what the user sees for a page or dialog that has an error. The form stays in the document
 * beside it, so the typed text is there again when the error ends.
 *
 * When the component throws, the user sees the box of GolemUI. When it draws nothing, the user sees
 * no reason why the page is hidden or does not react.
 *
 * @example
 * const ErrorView: AppErrorView = ({ health }) => (
 *   <MyAlert>{(health.code ?? 1000) >= 1000 ? health.message : 'Please try later.'}</MyAlert>
 * );
 */
export type AppErrorView = ComponentType<AppErrorViewProps>;

interface Props {
  view: AppErrorView;
  health: AppHealth;
  /** What the user sees when the view of the host throws. */
  fallback: ReactNode;
}

interface State {
  hasFailed: boolean;
  /** The view and the health of the last render. Another one gets a new try. */
  view: AppErrorView;
  health: AppHealth;
}

/**
 * Draws the error view of the host. Without this boundary, a view that throws removes the complete
 * React tree of the host. React itself writes the error to the console.
 */
export class AppErrorBoundary extends Component<Props, State> {
  public state: State = {
    hasFailed: false,
    view: this.props.view,
    health: this.props.health,
  };

  public static getDerivedStateFromError(): Partial<State> {
    return { hasFailed: true };
  }

  public static getDerivedStateFromProps(props: Props, state: State): Partial<State> | null {
    if (props.view === state.view && props.health === state.health) {
      return null;
    }
    return { hasFailed: false, view: props.view, health: props.health };
  }

  public render() {
    const { view: View, health, fallback } = this.props;
    return this.state.hasFailed ? fallback : <View health={health} />;
  }
}
