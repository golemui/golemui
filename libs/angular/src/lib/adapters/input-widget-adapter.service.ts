import { Injectable, signal } from '@angular/core';
import {
  type ControlTemplateData,
  type InputWidget,
  type ItemRenderItemData,
  type Validator,
  type WidgetExtraProps,
} from '@golemui/core';
import { endErrorOfLostText, resolveItemRenderer } from '@golemui/core/internals';
import { type AngularItemRenderer } from '../components/item-renderers/item-renderer';
import { BaseWidgetAdapter } from './base-widget.adapter';

/**
 * Connects an input widget to its form.
 *
 * @typeParam T - The type of the value of the widget.
 * @typeParam ExtraProps - The props of the widget.
 * @typeParam V - The type of the validator, for a widget that reads a rule other than `required`.
 */
@Injectable()
export class InputWidgetAdapter<
  T,
  ExtraProps extends WidgetExtraProps<'input'>,
  V = Validator,
> extends BaseWidgetAdapter<InputWidget<T>> {
  templateData = signal<ControlTemplateData<T, V> & ExtraProps>(
    {} as ControlTemplateData<T, V> & ExtraProps,
  );

  init(widget: InputWidget<T>) {
    this.setWidget(widget);

    if (this.isBrowser) {
      // Before the first data, because the widget can report an error of its own for them.
      const { store } = this.context;
      endErrorOfLostText(store, widget.path, store.getState().injectedValidations[widget.path]);
    }

    this.templateDataUpdater(this.templateData, (viewModel) => ({
      value: viewModel.value as T,
      errors: viewModel.errors,
      touched: viewModel.touched,
      // A repeater's rows only make sense while it is visible.
      ...(viewModel.widget !== undefined ? { rows: viewModel.rows } : {}),
    }));

    if (this.isBrowser) {
      this.context.emitEvent('load', this.widget);
    }
  }

  onValueChanged<T>(value: T) {
    this.callForm(() => {
      this.context.store.dispatch({
        type: 'SET_WIDGET_DATA',
        payload: { path: this.widget.path, data: value },
      });
      this.context.emitEvent('change', this.widget);
    });
  }

  /**
   * Repeater inputs only: writes the rows after the control removed the row at `index`. The touched
   * state, errors, injected issues and prop overrides of the other rows move with their rows.
   */
  onRowRemoved<T>(rows: T, index: number) {
    this.callForm(() => {
      this.context.store.dispatch({
        type: 'SET_WIDGET_DATA',
        payload: { path: this.widget.path, data: rows, rowChange: { type: 'removed', index } },
      });
      this.context.emitEvent('change', this.widget);
    });
  }

  /** Sends the `filter` event with the text that the user typed. */
  onFilter(filterText: string) {
    this.callForm(() => this.context.emitEvent('filter', this.widget, filterText));
  }

  injectValidationIssues(issues: string[] | null) {
    this.callForm(() =>
      this.context.store.dispatch({
        type: 'INJECT_VALIDATION_ISSUES',
        payload: { path: this.widget.path, issues, reportedByWidget: true },
      }),
    );
  }

  /**
   * The item renderer the form registers under `itemRendererKey`, or `defaultItemRenderer` when
   * there is none under that name. A missing one warns once in dev mode.
   */
  getItemRenderer<T extends ItemRenderItemData>(
    itemRendererKey: string | undefined,
    defaultItemRenderer: AngularItemRenderer<T>,
  ): AngularItemRenderer<T> {
    return resolveItemRenderer(
      this.context.itemRenderers as Record<string, AngularItemRenderer<T>> | undefined,
      itemRendererKey,
      defaultItemRenderer,
    );
  }

  onBlur() {
    this.callForm(() => {
      this.context.store.dispatch({
        type: 'ATTEMPT_VALIDATION',
        payload: { reason: 'blur', path: this.widget.path, uid: this.widget.uid },
      });
      this.context.emitEvent('blur', this.widget);
    });
  }

  // The form context can run the call later, so the check for a replaced widget is inside.
  private callForm(call: () => void) {
    this.context.callFromWidget(() => {
      if (this.belongsToCurrentForm()) {
        call();
      }
    });
  }
}
