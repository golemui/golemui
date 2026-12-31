import type { AppRootParts, AppTexts, GuiAppRuntime } from '@golemui/apps/internals';
import type { AppHealth } from '@golemui/apps/runtime';
import type { WithWidget } from '@golemui/core';
import type { WidgetSetDefinition } from '@golemui/core/internals';
import type { Component, HTMLAttributes } from 'vue';
import type { WidgetErrorFallbackProps } from './FormComponent.types.js';
import type { VueItemRenderer } from './item-renderers/item-renderers.js';

/** The props that an {@link AppErrorView} gets. */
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
 * When the component throws while Vue draws it, the user sees the box of GolemUI. When it draws
 * nothing, the user sees no reason why the page is hidden or does not react.
 *
 * @example
 * const ErrorView: AppErrorView = ({ health }) =>
 *   h(MyAlert, () => ((health.code ?? 1000) >= 1000 ? health.message : 'Please try later.'));
 */
export type AppErrorView = Component<AppErrorViewProps>;

/** Draws what the user sees in the place of one widget that has an error. */
export type WidgetErrorView = Component<WidgetErrorFallbackProps>;

/**
 * The props of the part `dialog` of an {@link AppWidgetSet}. Its default slot has the widgets of the
 * dialog.
 */
export interface AppDialogProps {
  /** The DOM id for the element of the title. */
  titleId: string;
  title: string;
}

/** The events of the part `dialog` of an {@link AppWidgetSet}. */
export type AppDialogEmits = {
  /**
   * The user closed the dialog, for example with Escape. The event can also come after the component
   * closed the dialog, and then it does nothing.
   */
  close: [];
};

/** The props of the part `leaveDialog` of an {@link AppWidgetSet}. */
export interface AppLeaveDialogProps {
  /** The DOM id for the element of the title. */
  titleId: string;
  texts: AppTexts;
}

/** The events of the part `leaveDialog` of an {@link AppWidgetSet}. */
export type AppLeaveDialogEmits = {
  /** The answer of the user. Escape is the answer `stay`. As `close`, it can also come later. */
  answer: [answer: 'leave' | 'stay'];
};

/**
 * What the component needs of a widget set: its widgets, and the parts that draw with them.
 *
 * Each of the two dialogs has a native `<dialog>` with the `titleId` in `aria-labelledby`. The
 * component finds it by this id, and closes it when the runtime closes the dialog.
 */
export type AppWidgetSet = WidgetSetDefinition<Component<WithWidget>, any> &
  AppRootParts & {
    /**
     * Draws an open modal dialog with a title. It has the props {@link AppDialogProps} and the events
     * {@link AppDialogEmits}.
     */
    dialog: Component<AppDialogProps>;
    /**
     * Draws the question about unsaved changes as an open alert dialog, with the first focus on the
     * button that keeps the page. It has the props {@link AppLeaveDialogProps} and the events
     * {@link AppLeaveDialogEmits}.
     */
    leaveDialog: Component<AppLeaveDialogProps>;
  };

/**
 * The props of a component that `createAppComponent` makes. Each other attribute goes to the root
 * element, a `<div class="gui-app">`: `class`, `style`, `id`, `data-*` and so on.
 *
 * @typeParam Dependencies - The services that the widgets of the widget set read.
 */
export interface WidgetSetAppProps<Dependencies extends object = object> {
  /**
   * The runtime to show. The component starts it after its first render, and stops it when Vue
   * removes the component, when `<KeepAlive>` puts it away, or when another runtime comes. With
   * `undefined` the root is empty. Give one runtime to one component at a time.
   *
   * With the runtime of an app, the component also shows the open dialog, the question about unsaved
   * changes and the messages for the user. It writes the title of the page into the title of the
   * document. A host that shows the messages or the title itself gives `onToast` or `onTitle` to
   * the runtime.
   */
  runtime: GuiAppRuntime | undefined;
  /**
   * The code of the own widgets of the host, by widget type. A type that the widget set has too
   * gets the widget of the host. Give it before the runtime or together with it: a page with a type
   * that has no loader shows the error of the page.
   */
  customWidgetLoaders?: { [type: string]: () => Promise<Component<WithWidget>> };
  /** The views of list items, by the name that a widget has in `itemRenderer`. */
  itemRenderers?: { [name: string]: VueItemRenderer<any> };
  /** The services that the widgets read, such as a Markdown parser. */
  dependencies?: Dependencies;
  /** Replaces the text for the user in the place of a page that has an error. */
  errorView?: AppErrorView;
  /** Replaces the text for the user in the place of one widget that has an error. */
  widgetErrorView?: WidgetErrorView;
}

/** The component type that `createAppComponent` returns. */
export type WidgetSetAppComponent<Dependencies extends object = object> = new () => {
  $props: WidgetSetAppProps<Dependencies> & HTMLAttributes;
};
