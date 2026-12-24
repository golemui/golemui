import type {
  FormEvent,
  FormHealth,
  FormInitConfig,
  FormSubmitEvent,
  FormWidget,
  ValidatorFn,
  WidgetErrors,
  WithWidget,
} from '@golemui/core';
import type { FormStore } from '@golemui/core/internals';
import type { Component } from 'vue';

export interface FormComponentHandle {
  /**
   * Returns a copy of the form data, as a form event would carry it now: without the values of
   * hidden inputs.
   */
  getData: () => Record<string, any>;
  setData: (data: Record<string, any>) => void;
  setMeta: (meta: Record<string, any>) => void;
  /**
   * Sets the form health. An errored health shows the boundary, freezes the form and stops its
   * submit event until `{ status: 'ok' }`.
   */
  setHealth: (health: FormHealth) => void;
  /** Gives the form a new definition and keeps its data and what the user did. A widget with the same uid, type and path keeps its component. */
  replaceDefinition: (formDef: FormInitConfig['formDef']) => void;
}

export interface FormComponentProps {
  config: FormInitConfig<Component<WithWidget>>;
  validators: ValidatorFn<any>;
  autocomplete?: string;
  /** Wraps the form (received as its default slot) and renders the error UI for an errored {@link FormHealth} via a `health` prop. Defaults to a red banner. */
  formHealthBoundary?: Component<FormHealthBoundaryProps>;
  /**
   * Renders in the place of a widget that the form cannot show: a widget with an error and no
   * computed values, or a widget that threw while it rendered. Defaults to a red box with the
   * type, the uid and the message.
   */
  widgetErrorFallback?: Component<WidgetErrorFallbackProps>;
  /**
   * Renders a `div` with the `id` and the `dir` of the form in the place of the `<form>` when the
   * definition has no action with `actionType: 'submit'`. Without it, every definition gets a
   * `<form>`.
   *
   * @internal
   */
  formOnlyWithSubmit?: boolean;
  /**
   * A form store that the host created and started. The form shows this store: it creates no store,
   * and it sends no action of its own when it starts or goes away. A widget can still report an
   * error of its value, or that it cannot be loaded. Of the `config`, the form reads only
   * `widgetLoaders`, `itemRenderers`, `localization` and `dependencies`. The form name and the
   * language come from the store.
   *
   * After a change to another store, the exposed methods act on the store of before until the next
   * update of the component.
   *
   * @internal
   */
  startedStore?: FormStore;
}

/** Props a {@link FormComponentProps.formHealthBoundary} component receives. */
export interface FormHealthBoundaryProps {
  health: FormHealth;
}

/** Props a {@link FormComponentProps.widgetErrorFallback} component receives. */
export interface WidgetErrorFallbackProps {
  /**
   * For a widget with an error and no computed values: an `Error` with the message of the error
   * of the widget, and that `WidgetError` as its `cause`. The same `Error` object while the
   * error of the widget is the same object. For a widget that threw while it rendered: the
   * thrown error.
   */
  error: Error;
  /** The widget. Its `uid` is the key of its entry in the `widget-errors` report. */
  widget: FormWidget<string>;
}

export type FormComponentEmits = {
  'form-event': [event: FormEvent];
  'form-submit': [event: FormSubmitEvent];
  'form-health': [health: FormHealth];
  /**
   * The errors of the widgets, by uid: the report of the started form first, also when it is
   * empty, then each new report. Not sent during a server render.
   */
  'widget-errors': [report: WidgetErrors];
};
