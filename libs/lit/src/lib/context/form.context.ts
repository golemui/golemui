import { FormContext, type WithWidget } from '@golemui/core';
import {
  createWidgetErrorSource,
  noWidgetErrorSource,
  type WidgetErrorSource,
} from '@golemui/core/internals';
import { createContext } from '@lit/context';

export const formContext = createContext<LitFormContext<any>>('guiFormContext');

export class LitFormContext<T extends WithWidget> extends FormContext<T> {
  /**
   * The errors of the widgets of the current store. Each `gui-widget` reads the error of its uid
   * here, before it renders the element of its widget. Each start of the form gets a new source.
   */
  widgetErrorSource: WidgetErrorSource = noWidgetErrorSource;

  override initialize(...args: Parameters<FormContext<T>['initialize']>) {
    super.initialize(...args);
    this.widgetErrorSource = createWidgetErrorSource(this.store);
  }

  /** @internal */
  override useStore(...args: Parameters<FormContext<T>['useStore']>) {
    super.useStore(...args);
    this.widgetErrorSource = createWidgetErrorSource(this.store);
  }
}
