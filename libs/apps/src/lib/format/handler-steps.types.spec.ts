import { describe, expectTypeOf, it } from 'vitest';
import {
  appEffectNames,
  type AppEffectName,
  type AppHandler,
  type CloseDialogStep,
  type EmitStep,
  type FormDataStep,
  type FormErrorsStep,
  type FormPropStep,
  type HandlerStep,
  type NavigateStep,
  type OpenDialogStep,
  type ReloadStep,
  type RequestStep,
  type SetStep,
  type ToastLevel,
  type ToastStep,
  type ValidateStep,
} from './handler-steps';

/** Checks an object literal against `Step`, with the check for keys that the type does not have. */
function acceptStep<Step extends HandlerStep>(_step: Step): void {
  return undefined;
}

describe('the steps of a handler', () => {
  it('has twelve effects, and every step type has one of them', () => {
    expectTypeOf(appEffectNames).toEqualTypeOf<
      readonly [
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
      ]
    >();
    expectTypeOf<HandlerStep['effect']>().toEqualTypeOf<AppEffectName>();
  });

  it('finds the type of a step from its effect', () => {
    expectTypeOf<Extract<HandlerStep, { effect: 'navigate' }>>().toEqualTypeOf<NavigateStep>();
    expectTypeOf<Extract<HandlerStep, { effect: 'request' }>>().toEqualTypeOf<RequestStep>();
    expectTypeOf<Extract<HandlerStep, { effect: 'reload' }>>().toEqualTypeOf<ReloadStep>();
    expectTypeOf<Extract<HandlerStep, { effect: 'set' }>>().toEqualTypeOf<SetStep>();
    expectTypeOf<Extract<HandlerStep, { effect: 'validate' }>>().toEqualTypeOf<ValidateStep>();
    expectTypeOf<Extract<HandlerStep, { effect: 'formData' }>>().toEqualTypeOf<FormDataStep>();
    expectTypeOf<Extract<HandlerStep, { effect: 'formErrors' }>>().toEqualTypeOf<FormErrorsStep>();
    expectTypeOf<Extract<HandlerStep, { effect: 'formProp' }>>().toEqualTypeOf<FormPropStep>();
    expectTypeOf<Extract<HandlerStep, { effect: 'toast' }>>().toEqualTypeOf<ToastStep>();
    expectTypeOf<Extract<HandlerStep, { effect: 'openDialog' }>>().toEqualTypeOf<OpenDialogStep>();
    expectTypeOf<
      Extract<HandlerStep, { effect: 'closeDialog' }>
    >().toEqualTypeOf<CloseDialogStep>();
    expectTypeOf<Extract<HandlerStep, { effect: 'emit' }>>().toEqualTypeOf<EmitStep>();
  });

  it('accepts one valid step of each effect', () => {
    acceptStep<NavigateStep>({
      effect: 'navigate',
      page: 'pages.customer',
      params: { id: '{{ $event.detail.value }}' },
      query: { tab: 'orders' },
      replace: true,
    });
    acceptStep<RequestStep>({
      effect: 'request',
      id: 'saved',
      request: 'requests.customers.update',
      args: { id: '{{ $route.params.id }}', customer: '{{ $event.data }}' },
    });
    acceptStep<ReloadStep>({ effect: 'reload', source: 'sources.customers' });
    acceptStep<SetStep>({
      effect: 'set',
      path: 'app.lastSaved',
      value: '{{ $results.saved.name }}',
    });
    acceptStep<ValidateStep>({ effect: 'validate' });
    acceptStep<FormDataStep>({ effect: 'formData', path: 'address.city', value: 'Girona' });
    acceptStep<FormErrorsStep>({ effect: 'formErrors', issues: '{{ $error.issues }}' });
    acceptStep<FormPropStep>({ effect: 'formProp', uid: 'save', prop: 'loading', value: true });
    acceptStep<ToastStep>({
      effect: 'toast',
      level: 'success',
      text: 'Saved {{ $results.saved.name }}',
    });
    acceptStep<OpenDialogStep>({
      effect: 'openDialog',
      id: 'answer',
      dialog: 'dialogs.confirmDelete',
      context: { name: '{{ $event.data.name }}' },
      data: { reason: '' },
    });
    acceptStep<CloseDialogStep>({ effect: 'closeDialog', result: '{{ $event.data }}' });
    acceptStep<EmitStep>({ effect: 'emit', name: 'customerSaved', context: { id: 7 } });
  });

  it('accepts the keys that every step has', () => {
    acceptStep<ToastStep>({
      effect: 'toast',
      id: 'told',
      when: "$results.saved.status === 'ok'",
      level: 'info',
      text: 'Saved',
      onError: [{ effect: 'toast', level: 'error', text: '{{ $error.message }}' }],
    });
  });

  it('rejects a step that misses one of its required keys', () => {
    // @ts-expect-error a navigate step needs the key `page`
    acceptStep<NavigateStep>({ effect: 'navigate' });
    // @ts-expect-error a request step needs the key `request`
    acceptStep<RequestStep>({ effect: 'request', args: {} });
    // @ts-expect-error a reload step needs the key `source`
    acceptStep<ReloadStep>({ effect: 'reload' });
    // @ts-expect-error a set step needs the key `path`
    acceptStep<SetStep>({ effect: 'set', value: 1 });
    // @ts-expect-error a set step needs the key `value`
    acceptStep<SetStep>({ effect: 'set', path: 'app.lastSaved' });
    // @ts-expect-error a formData step needs the key `path`
    acceptStep<FormDataStep>({ effect: 'formData', value: 1 });
    // @ts-expect-error a formData step needs the key `value`
    acceptStep<FormDataStep>({ effect: 'formData', path: 'name' });
    // @ts-expect-error a formErrors step needs the key `issues`
    acceptStep<FormErrorsStep>({ effect: 'formErrors' });
    // @ts-expect-error a formProp step needs the key `uid`
    acceptStep<FormPropStep>({ effect: 'formProp', prop: 'loading', value: true });
    // @ts-expect-error a formProp step needs the key `prop`
    acceptStep<FormPropStep>({ effect: 'formProp', uid: 'save', value: true });
    // @ts-expect-error a formProp step needs the key `value`
    acceptStep<FormPropStep>({ effect: 'formProp', uid: 'save', prop: 'loading' });
    // @ts-expect-error a toast step needs the key `level`
    acceptStep<ToastStep>({ effect: 'toast', text: 'Saved' });
    // @ts-expect-error a toast step needs the key `text`
    acceptStep<ToastStep>({ effect: 'toast', level: 'success' });
    // @ts-expect-error an openDialog step needs the key `dialog`
    acceptStep<OpenDialogStep>({ effect: 'openDialog' });
    // @ts-expect-error an emit step needs the key `name`
    acceptStep<EmitStep>({ effect: 'emit' });
  });

  it('rejects a reference with no prefix or with the prefix of another collection', () => {
    // @ts-expect-error `page` starts with "pages."
    acceptStep<NavigateStep>({ effect: 'navigate', page: 'customer' });
    // @ts-expect-error `request` starts with "requests."
    acceptStep<RequestStep>({ effect: 'request', request: 'customers.update' });
    // @ts-expect-error `source` starts with "sources."
    acceptStep<ReloadStep>({ effect: 'reload', source: 'pages.customers' });
    // @ts-expect-error `path` of a set step starts with "app."
    acceptStep<SetStep>({ effect: 'set', path: 'lastSaved', value: 1 });
    // @ts-expect-error `dialog` starts with "dialogs."
    acceptStep<OpenDialogStep>({ effect: 'openDialog', dialog: 'handlers.confirmDelete' });
  });

  it('rejects a value of a wrong type', () => {
    // @ts-expect-error `replace` is a boolean
    acceptStep<NavigateStep>({ effect: 'navigate', page: 'pages.customer', replace: 'yes' });
    // @ts-expect-error `level` is one of the four levels
    acceptStep<ToastStep>({ effect: 'toast', level: 'loud', text: 'Saved' });
    // @ts-expect-error `text` is a text
    acceptStep<ToastStep>({ effect: 'toast', level: 'info', text: 7 });
    // @ts-expect-error `id` is a text
    acceptStep<ValidateStep>({ effect: 'validate', id: 1 });
    // @ts-expect-error `when` is the text of an expression
    acceptStep<ValidateStep>({ effect: 'validate', when: true });
    // @ts-expect-error a value of a step is JSON, so it holds no function
    acceptStep<SetStep>({ effect: 'set', path: 'app.lastSaved', value: () => 1 });
    // @ts-expect-error `onError` is a list of steps
    acceptStep<ValidateStep>({ effect: 'validate', onError: { effect: 'closeDialog' } });
  });

  it('rejects a value of a wrong type in a key of each effect', () => {
    // @ts-expect-error each item of `onError` is a step
    acceptStep<ValidateStep>({ effect: 'validate', onError: [{ effect: 'download' }] });
    acceptStep<NavigateStep>({
      effect: 'navigate',
      page: 'pages.customer',
      // @ts-expect-error a param is JSON, so it holds no function
      params: { id: () => 1 },
      // @ts-expect-error a value of the query is JSON, so it holds no function
      query: { tab: () => 'orders' },
    });
    acceptStep<RequestStep>({
      effect: 'request',
      request: 'requests.customers.update',
      // @ts-expect-error an arg is JSON, so it holds no function
      args: { id: () => 1 },
    });
    acceptStep<FormDataStep>({
      effect: 'formData',
      // @ts-expect-error `path` is a text
      path: 7,
      // @ts-expect-error a value of a step is JSON, so it holds no function
      value: () => 'Girona',
    });
    // @ts-expect-error the issues are JSON, so they hold no function
    acceptStep<FormErrorsStep>({ effect: 'formErrors', issues: () => ({}) });
    acceptStep<FormPropStep>({
      effect: 'formProp',
      // @ts-expect-error `uid` is a text
      uid: 7,
      // @ts-expect-error `prop` is a text
      prop: 7,
      // @ts-expect-error a value of a step is JSON, so it holds no function
      value: () => true,
    });
    acceptStep<OpenDialogStep>({
      effect: 'openDialog',
      dialog: 'dialogs.confirmDelete',
      // @ts-expect-error a value of the context is JSON, so it holds no function
      context: { name: () => 'Ada' },
      // @ts-expect-error the data of the form is JSON, so it holds no function
      data: () => ({}),
    });
    // @ts-expect-error the result of a dialog is JSON, so it holds no function
    acceptStep<CloseDialogStep>({ effect: 'closeDialog', result: () => 1 });
    acceptStep<EmitStep>({
      effect: 'emit',
      // @ts-expect-error `name` is a text
      name: 7,
      // @ts-expect-error a value of the context is JSON, so it holds no function
      context: { id: () => 7 },
    });
  });

  it('accepts the issues of a formErrors step as a map or as one `{{ }}`', () => {
    acceptStep<FormErrorsStep>({
      effect: 'formErrors',
      issues: { email: 'Email is taken', 'address.city': ['Required', 'Too short'], name: null },
    });
    acceptStep<FormErrorsStep>({ effect: 'formErrors', issues: {} });
    acceptStep<FormErrorsStep>({ effect: 'formErrors', issues: '{{ $error.fields }}' });
  });

  it('rejects issues of a formErrors step that are no map and not one `{{ }}`', () => {
    // @ts-expect-error the issues as a text are exactly one `{{ }}`
    acceptStep<FormErrorsStep>({ effect: 'formErrors', issues: 'Saved' });
    // @ts-expect-error the issues are a map, not a list
    acceptStep<FormErrorsStep>({ effect: 'formErrors', issues: ['Email is taken'] });
    // @ts-expect-error the issues are a map, not a number
    acceptStep<FormErrorsStep>({ effect: 'formErrors', issues: 7 });
    // @ts-expect-error the issues are a map, not `null`
    acceptStep<FormErrorsStep>({ effect: 'formErrors', issues: null });
  });

  it('rejects an issue of one input that is no text, no list of texts and not `null`', () => {
    // @ts-expect-error an issue of one input is not a map
    acceptStep<FormErrorsStep>({ effect: 'formErrors', issues: { address: { city: 'Bad' } } });
    // @ts-expect-error an issue of one input is not a number
    acceptStep<FormErrorsStep>({ effect: 'formErrors', issues: { email: 7 } });
    // @ts-expect-error an issue of one input is not a boolean
    acceptStep<FormErrorsStep>({ effect: 'formErrors', issues: { email: false } });
    // @ts-expect-error each message of a list is a text
    acceptStep<FormErrorsStep>({ effect: 'formErrors', issues: { email: ['Required', 7] } });
  });

  it('accepts the data of an openDialog step as an object or as one `{{ }}`', () => {
    acceptStep<OpenDialogStep>({
      effect: 'openDialog',
      dialog: 'dialogs.editEmail',
      data: { email: '{{ $event.data.email }}', tags: ['new'], address: { city: 'Girona' } },
    });
    acceptStep<OpenDialogStep>({ effect: 'openDialog', dialog: 'dialogs.editEmail', data: {} });
    acceptStep<OpenDialogStep>({
      effect: 'openDialog',
      dialog: 'dialogs.editEmail',
      data: '{{ $sources.customer.data }}',
    });
  });

  it('rejects data of an openDialog step that is no object and not one `{{ }}`', () => {
    // @ts-expect-error the data as a text is exactly one `{{ }}`
    acceptStep<OpenDialogStep>({ effect: 'openDialog', dialog: 'dialogs.editEmail', data: 'a' });
    // @ts-expect-error the data is an object, not a number
    acceptStep<OpenDialogStep>({ effect: 'openDialog', dialog: 'dialogs.editEmail', data: 7 });
    // @ts-expect-error the data is an object, not a list
    acceptStep<OpenDialogStep>({ effect: 'openDialog', dialog: 'dialogs.editEmail', data: [1] });
    // @ts-expect-error the data is an object, not `null`
    acceptStep<OpenDialogStep>({ effect: 'openDialog', dialog: 'dialogs.editEmail', data: null });
  });

  it('rejects a key of another effect and an unknown effect', () => {
    // @ts-expect-error a toast step has no key `page`
    acceptStep<ToastStep>({ effect: 'toast', level: 'info', text: 'Saved', page: 'pages.home' });
    // @ts-expect-error a closeDialog step has no key `dialog`
    acceptStep<HandlerStep>({ effect: 'closeDialog', dialog: 'dialogs.confirmDelete' });
    // @ts-expect-error `download` is not an effect
    acceptStep<HandlerStep>({ effect: 'download' });
  });

  it('gives the four levels of a toast and a handler as a list of steps', () => {
    expectTypeOf<ToastLevel>().toEqualTypeOf<'info' | 'success' | 'warning' | 'error'>();
    expectTypeOf<AppHandler>().toEqualTypeOf<HandlerStep[]>();
  });
});
