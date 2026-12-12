import { type InputSignal, type OutputEmitterRef, type Type } from '@angular/core';
import { type WidgetErrorFallback, type WidgetSetFormComponent } from '@golemui/angular';
import { type WidgetErrors } from '@golemui/core';
import { describe, expectTypeOf, it } from 'vitest';
import { type FormComponent } from './components/form/form.component';

// Type tests of the inputs and outputs of the form components. `tsc -p tsconfig.spec.json`
// checks this file, so an `expectTypeOf` whose two types differ fails the type check.

describe('the types of the widget errors of gui-form', () => {
  it('takes a component class as widgetErrorFallback', () => {
    expectTypeOf<WidgetErrorFallback>().toEqualTypeOf<Type<unknown>>();
    expectTypeOf<FormComponent['widgetErrorFallback']>().toEqualTypeOf<
      InputSignal<WidgetErrorFallback | undefined>
    >();
    expectTypeOf<WidgetSetFormComponent['widgetErrorFallback']>().toEqualTypeOf<
      InputSignal<WidgetErrorFallback | undefined>
    >();
  });

  it('gives the widgetErrors handler the report', () => {
    expectTypeOf<FormComponent['widgetErrors']>().toEqualTypeOf<OutputEmitterRef<WidgetErrors>>();
    expectTypeOf<WidgetSetFormComponent['widgetErrors']>().toEqualTypeOf<
      OutputEmitterRef<WidgetErrors>
    >();
    expectTypeOf<
      Parameters<Parameters<FormComponent['widgetErrors']['subscribe']>[0]>[0]
    >().toEqualTypeOf<WidgetErrors>();
  });
});
