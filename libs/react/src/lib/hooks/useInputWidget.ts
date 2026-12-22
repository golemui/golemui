import { type FormWidget, type InputWidget, type WidgetExtraProps } from '@golemui/core';
import { useCallback, useEffect, useRef } from 'react';
import { useReactFormContext } from '../ReactFormContext.js';
import { buildTemplateData, type WithFlattenedProps } from './internal/template-data.js';
import { useLatestWidget } from './internal/use-latest-widget.js';
import { useWidgetIds } from './internal/use-widget-ids.js';
import { useViewModelAccumulator, useWidgetViewModel } from './internal/use-widget-view-model.js';

type InputTemplateData<T, ExtraProps extends WidgetExtraProps<'input'>> = WithFlattenedProps<
  InputWidget<T, string>,
  ExtraProps
> & {
  /** The data at the widget's path. */
  value?: T;
  /** The errors to show: empty until the input is touched. */
  errors: string[];
  /** Whether the input is touched and may show its errors. */
  touched?: boolean;
  /**
   * Repeater inputs only: one row layout node per row of the array value, uid and path already indexed
   */
  rows?: FormWidget<string>[];
};

export function useInputWidget<T, ExtraProps extends WidgetExtraProps<'input'>>(
  widget: InputWidget<T, string>,
) {
  const { formContext } = useReactFormContext();
  const ids = useWidgetIds(formContext, widget.uid);

  const viewModel = useWidgetViewModel<T>(formContext.store, widget.uid);
  const templateData = useViewModelAccumulator<InputTemplateData<T, ExtraProps>>(
    viewModel,
    (previous, currentViewModel) =>
      buildTemplateData(
        previous ?? ({} as InputTemplateData<T, ExtraProps>),
        currentViewModel,
        formContext.dependencies,
        (vm) => ({
          value: vm.value,
          // `errors` is shared between widgets while the form is untouched, so never write into it.
          errors: vm.errors,
          touched: vm.touched,
          // Keep the last rows while hidden, the view model empties them.
          ...(vm.widget !== undefined ? { rows: vm.rows } : {}),
        }),
      ),
  );

  // The effect runs again for a new `widget` or `formContext` object, which is not a new
  // widget. So emit `load` once per uid and store, not once per widget object identity.
  const lastLoad = useRef<{ store: unknown; uid: string } | undefined>(undefined);
  useEffect(() => {
    if (lastLoad.current?.store === formContext.store && lastLoad.current?.uid === widget.uid) {
      return;
    }
    lastLoad.current = { store: formContext.store, uid: widget.uid };
    formContext.emitEvent('load', widget);
  }, [formContext, widget]);

  // The functions below read the widget of the last render. So each one stays the same function
  // when a new definition gives the widget a new object.
  const latestWidget = useLatestWidget(widget);

  const onValueChanged = useCallback(
    (newValue: T) => {
      const currentWidget = latestWidget.current;
      formContext.store.dispatch({
        type: 'SET_WIDGET_DATA',
        payload: { path: currentWidget.path, data: newValue },
      });
      formContext.emitEvent('change', currentWidget);
    },
    [latestWidget, formContext],
  );

  /**
   * Repeater inputs only: writes the rows after the control removed the row at `index`. The touched
   * state, errors, injected issues and prop overrides of the other rows move with their rows.
   *
   * A repeater component calls it for each row that it removes. With `onValueChanged` and the
   * shorter list, the store cannot know which row is gone. Then the state of the rows stays at
   * the positions of before. And while a new definition waits, the values that `setData` set in
   * the rows after the removed row are removed when the form computes that definition.
   */
  const onRowRemoved = useCallback(
    (newRows: T, index: number) => {
      const currentWidget = latestWidget.current;
      formContext.store.dispatch({
        type: 'SET_WIDGET_DATA',
        payload: { path: currentWidget.path, data: newRows, rowChange: { type: 'removed', index } },
      });
      formContext.emitEvent('change', currentWidget);
    },
    [latestWidget, formContext],
  );

  const onFilter = useCallback(
    (newValue: T) => {
      formContext.emitEvent('filter', latestWidget.current, newValue);
    },
    [latestWidget, formContext],
  );

  const injectValidationIssues = useCallback(
    (issues: string[] | null) => {
      formContext.store.dispatch({
        type: 'INJECT_VALIDATION_ISSUES',
        payload: { path: latestWidget.current.path, issues, reportedByWidget: true },
      });
    },
    [latestWidget, formContext],
  );

  const onBlur = useCallback(() => {
    const currentWidget = latestWidget.current;
    formContext.store.dispatch({
      type: 'ATTEMPT_VALIDATION',
      payload: { reason: 'blur', path: currentWidget.path, uid: currentWidget.uid },
    });
    formContext.emitEvent('blur', currentWidget);
  }, [formContext, latestWidget]);

  return {
    uid: widget.uid,
    /**
     * The form's `formName`. Every DOM id the widget renders starts with it, so two forms on one
     * page never share an id: pass it as `idPrefix` to GolemUI Components.
     */
    formName: ids.formName,
    /**
     * The widget uid behind the form's name: the DOM id of the widget's control, which the ids of
     * its other parts extend (`${domId}_label`, `${domId}-list`).
     */
    domId: ids.domId,
    templateData,
    onValueChanged,
    onRowRemoved,
    onFilter,
    onBlur,
    injectValidationIssues,
  };
}
