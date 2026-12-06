import type {
  FormEvent,
  FormHealth,
  FormInitConfig,
  FormSubmitEvent,
  ValidatorFn,
  WithWidget,
} from '@golemui/core';
import type { Component } from 'vue';

export interface FormComponentHandle {
  /**
   * Returns a copy of the form data, as a form event would carry it now: without the values of
   * hidden inputs.
   */
  getData: () => Record<string, any>;
  setData: (data: Record<string, any>) => void;
  setMeta: (meta: Record<string, any>) => void;
  /** Sets the form health. An errored health shows the boundary and freezes the form until `{ status: 'ok' }`. */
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
}

/** Props a {@link FormComponentProps.formHealthBoundary} component receives. */
export interface FormHealthBoundaryProps {
  health: FormHealth;
}

export type FormComponentEmits = {
  'form-event': [event: FormEvent];
  'form-submit': [event: FormSubmitEvent];
  'form-health': [health: FormHealth];
};
