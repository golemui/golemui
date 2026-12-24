import { Injectable, type Signal, signal, type Type } from '@angular/core';
import { FormContext, type WithWidget } from '@golemui/core';
import {
  createWidgetErrorSource,
  noWidgetErrorSource,
  type WidgetErrorSource,
} from '@golemui/core/internals';

@Injectable()
export class AngularFormContext<T extends Type<WithWidget>> extends FormContext<T> {
  /**
   * The errors of the single widgets of the current store. `initialize` and `useStore` make a new
   * one for each start of the form. The widget directive reads the error of its widget from it.
   */
  widgetErrorSource: WidgetErrorSource = noWidgetErrorSource;

  /**
   * The component that the form shows in the place of a widget with an error and no computed
   * values. `undefined` gives the default fallback. The form component sets it to its
   * `widgetErrorFallback` input.
   */
  widgetErrorFallback: Signal<Type<unknown> | undefined> = signal(undefined);

  override initialize(...args: Parameters<FormContext<T>['initialize']>): void {
    super.initialize(...args);
    this.widgetErrorSource = createWidgetErrorSource(this.store);
  }

  /** @internal */
  override useStore(...args: Parameters<FormContext<T>['useStore']>): void {
    super.useStore(...args);
    this.widgetErrorSource = createWidgetErrorSource(this.store);
  }
}
