import type { FormEvent, FormHealth, FormSubmitEvent, WidgetErrors } from '@golemui/core';
import type { GuiFormInitConfig } from '@golemui/gui-shared';
import type { Component } from 'vue';

export interface GuiFormProps {
  config: GuiFormInitConfig;
  autocomplete?: string;
  /** Wraps the form and renders the error UI for an errored FormHealth. Defaults to a red banner. */
  formHealthBoundary?: Component;
  /**
   * Renders in the place of a widget that the form cannot show: a widget with an error and no
   * computed values, or a widget that threw while it rendered. It gets the props `error` and
   * `widget`. Defaults to a red box with the type, the uid and the message.
   */
  widgetErrorFallback?: Component;
}

export type GuiFormEmits = {
  'form-event': [event: FormEvent];
  'form-submit': [event: FormSubmitEvent];
  'form-health': [health: FormHealth];
  /**
   * The errors of the widgets, by uid: the report of the started form first, also when it is
   * empty, then each new report. Not sent during a server render.
   */
  'widget-errors': [report: WidgetErrors];
};

export interface GuiFormHandle {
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
  replaceDefinition: (formDef: GuiFormInitConfig['formDef']) => void;
}
