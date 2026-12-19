import type { FormEvent, FormHealth, FormSubmitEvent, WidgetErrors } from '@golemui/core';
import { type GuiFormInitConfig } from '@golemui/gui-shared';
import { initValidators } from '@golemui/gui-validators';
import {
  createFormComponent,
  type FormComponentHandle,
  type FormHealthBoundary,
  type WidgetErrorFallback,
} from '@golemui/react';
import { type ForwardRefExoticComponent, type PropsWithoutRef, type RefAttributes } from 'react';
import { widgetLoaders } from '../widget.loaders.js';

export interface ReactFormComponentProps {
  config: GuiFormInitConfig;
  autocomplete?: string;
  formEvent?: (event: FormEvent) => void;
  formSubmit?: (event: FormSubmitEvent) => void;
  formHealth?: (formHealth: FormHealth) => void;
  /**
   * Gets the errors of the widgets, by the uid of each widget with an error: the errors of the
   * started form first, also when no widget has one, then each change. Not called during a server
   * render.
   */
  widgetErrors?: (report: WidgetErrors) => void;
  /** Wraps the form and renders the error UI for an errored FormHealth. Defaults to a red banner. */
  formHealthBoundary?: FormHealthBoundary;
  /**
   * Replacement UI for a widget that threw, and for a widget with an error and no computed values.
   * Defaults to a red box with the widget type, the uid and the error message.
   */
  widgetErrorFallback?: WidgetErrorFallback;
}

// The explicit type annotation keeps the public GuiForm type expressed in
// gui's own prop names. The assignment fails to compile if these props ever
// drift from what the factory-built component accepts.
export const GuiForm: ForwardRefExoticComponent<
  PropsWithoutRef<ReactFormComponentProps> & RefAttributes<FormComponentHandle>
> = createFormComponent<GuiFormInitConfig>({
  widgetLoaders,
  validators: initValidators,
});

GuiForm.displayName = 'GuiForm';
