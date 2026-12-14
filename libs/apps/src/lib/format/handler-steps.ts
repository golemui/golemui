import type { TemplateValue } from './json-value';
import type {
  AppStateReference,
  DialogReference,
  PageReference,
  RequestReference,
  SourceReference,
} from './references';

/** The effects of a step, in the order of the documentation. */
export const appEffectNames = [
  'navigate',
  'request',
  'reload',
  'set',
  'validate',
  'formData',
  'formErrors',
  'formProp',
  'toast',
  'openDialog',
  'closeDialog',
  'emit',
] as const;

/** The effect of a step: one of the names in `appEffectNames`. */
export type AppEffectName = (typeof appEffectNames)[number];

/** The keys that every step has. */
export type StepBase = {
  /** Names the result of the step. Later steps of the handler read it as `$results.<id>`. */
  id?: string;
  /** An expression with no `{{ }}`. The step runs only when the result is exactly `true`. */
  when?: string;
  /** The steps that run when this step fails. They read the failure as `$error`. */
  onError?: HandlerStep[];
};

/** Shows another page. */
export type NavigateStep = StepBase & {
  effect: 'navigate';
  page: PageReference;
  /** The values of the `:name` parts of the path of the page. */
  params?: { [name: string]: TemplateValue };
  /** The values of the query part of the address. */
  query?: { [name: string]: TemplateValue };
  /** `true` replaces the current entry of the browser history. */
  replace?: boolean;
};

/** Calls a request of the host. With an `id`, the result is `$results.<id>`. */
export type RequestStep = StepBase & {
  effect: 'request';
  request: RequestReference;
  args?: { [name: string]: TemplateValue };
};

/** Loads a source again, with its current args. */
export type ReloadStep = StepBase & {
  effect: 'reload';
  source: SourceReference;
};

/** Writes a value into the `app` key of the document. */
export type SetStep = StepBase & {
  effect: 'set';
  path: AppStateReference;
  value: TemplateValue;
};

/** Validates the form of the page or dialog. The handler stops when the form is not valid. */
export type ValidateStep = StepBase & {
  effect: 'validate';
};

/** Writes a value into the data of the form. */
export type FormDataStep = StepBase & {
  effect: 'formData';
  /** The dot path of the value in the data of the form. */
  path: string;
  value: TemplateValue;
};

/** Shows validation issues on the inputs of the form. */
export type FormErrorsStep = StepBase & {
  effect: 'formErrors';
  /** A map from the dot path of an input to one message or a list of messages. */
  issues: TemplateValue;
};

/** Changes one prop of one widget of the form. */
export type FormPropStep = StepBase & {
  effect: 'formProp';
  /** The name of the widget: its uid, or the path of an input with no uid. */
  uid: string;
  prop: string;
  value: TemplateValue;
};

/** The levels of a toast. */
export type ToastLevel = 'info' | 'success' | 'warning' | 'error';

/** Asks the host to show a short message. */
export type ToastStep = StepBase & {
  effect: 'toast';
  level: ToastLevel;
  text: string;
};

/** Opens a dialog. With an `id`, the handler waits and the result of the dialog is `$results.<id>`. */
export type OpenDialogStep = StepBase & {
  effect: 'openDialog';
  dialog: DialogReference;
  /** The values that the dialog reads as `$dialog`. */
  context?: { [name: string]: TemplateValue };
  /** The first data of the form of the dialog. */
  data?: TemplateValue;
};

/** Closes the open dialog. */
export type CloseDialogStep = StepBase & {
  effect: 'closeDialog';
  /** The value that the step which opened the dialog gets as its result. */
  result?: TemplateValue;
};

/** Sends an event with a name to the host. */
export type EmitStep = StepBase & {
  effect: 'emit';
  name: string;
  context?: { [name: string]: TemplateValue };
};

/**
 * One step of a handler. The key `effect` says what the step does and which other keys it has.
 *
 * @example
 * const step: HandlerStep = { effect: 'navigate', page: 'pages.customers' };
 */
export type HandlerStep =
  | NavigateStep
  | RequestStep
  | ReloadStep
  | SetStep
  | ValidateStep
  | FormDataStep
  | FormErrorsStep
  | FormPropStep
  | ToastStep
  | OpenDialogStep
  | CloseDialogStep
  | EmitStep;

/**
 * A handler: the steps that run in order after an event. A step that fails stops the handler.
 *
 * @example
 * const saveCustomer: AppHandler = [
 *   { effect: 'request', request: 'requests.customers.update', args: { customer: '{{ $event.data }}' } },
 *   { effect: 'navigate', page: 'pages.customers' },
 * ];
 */
export type AppHandler = HandlerStep[];
