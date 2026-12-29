import {
  type FormWidget,
  type InputWidget,
  type Validator,
  type WidgetExtraProps,
} from '@golemui/core';
import { endErrorOfLostText } from '@golemui/core/internals';
import { useCallback, useEffect, useRef } from 'react';
import { useReactFormContext } from '../ReactFormContext.js';
import { buildTemplateData, type WithFlattenedProps } from './internal/template-data.js';
import { useBrowserLayoutEffect } from './internal/use-browser-layout-effect.js';
import { useLatestWidget } from './internal/use-latest-widget.js';
import { useWidgetIds } from './internal/use-widget-ids.js';
import { useViewModelAccumulator, useWidgetViewModel } from './internal/use-widget-view-model.js';

type InputTemplateData<T, ExtraProps extends WidgetExtraProps<'input'>, V> = WithFlattenedProps<
  Omit<InputWidget<T, string>, 'validator'>,
  ExtraProps
> & {
  /** The data at the widget's path. */
  value?: T;
  /** The errors to show: empty until the input is touched. */
  errors: string[];
  /** Whether the input is touched and may show its errors. */
  touched?: boolean;
  /** The validator of the widget, with the result of each `{{ }}` in it. */
  validator?: V;
  /**
   * Repeater inputs only: one row layout node per row of the array value, uid and path already indexed
   */
  rows?: FormWidget<string>[];
};

/**
 * The result of {@link useInputWidget}. The hook has a written return type, because TypeScript
 * writes the inferred type of `templateData` as `never` into the declaration file.
 */
export interface UseInputWidgetReturn<
  T,
  ExtraProps extends WidgetExtraProps<'input'>,
  V = Validator,
> {
  uid: string;
  /**
   * The form's `formName`. Every DOM id the widget renders starts with it, so two forms on one
   * page never share an id: pass it as `idPrefix` to GolemUI Components.
   */
  formName: string;
  /**
   * The widget uid behind the form's name: the DOM id of the widget's control, which the ids of
   * its other parts extend (`${domId}_label`, `${domId}-list`).
   */
  domId: string;
  templateData: InputTemplateData<T, ExtraProps, V>;
  onValueChanged: (newValue: T) => void;
  /**
   * Repeater inputs only: writes the rows after the control removed the row at `index`. The touched
   * state, errors, injected issues and prop overrides of the other rows move with their rows.
   *
   * A repeater component calls it for each row that it removes. With `onValueChanged` and the
   * shorter list, the store cannot know which row is gone. Then the state of the rows stays at
   * the positions of before. And while a new definition waits, the values that `setData` set in
   * the rows after the removed row are removed when the form computes that definition.
   */
  onRowRemoved: (newRows: T, index: number) => void;
  /** Sends the `filter` event with the text that the user typed. */
  onFilter: (filterText: string) => void;
  onBlur: () => void;
  injectValidationIssues: (issues: string[] | null) => void;
}

/**
 * Connects an input widget to its form.
 *
 * @typeParam T - The type of the value of the widget.
 * @typeParam ExtraProps - The props of the widget.
 * @typeParam V - The type of the validator, for a widget that reads a rule other than `required`.
 * @param widget - The widget of the form definition.
 * @returns The data to render and the functions that report what the user does.
 */
export function useInputWidget<T, ExtraProps extends WidgetExtraProps<'input'>, V = Validator>(
  widget: InputWidget<T, string>,
): UseInputWidgetReturn<T, ExtraProps, V> {
  const { formContext } = useReactFormContext();
  const ids = useWidgetIds(formContext, widget.uid);

  const viewModel = useWidgetViewModel<T>(formContext.store, widget.uid);
  const templateData = useViewModelAccumulator<InputTemplateData<T, ExtraProps, V>>(
    viewModel,
    (previous, currentViewModel) =>
      buildTemplateData(
        previous ?? ({} as InputTemplateData<T, ExtraProps, V>),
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

  // A child or a ref of the widget can report an error of its own before the effect runs, and that
  // error must stay. So the first render keeps the issues of before.
  const lastStart = useRef<
    | { store: unknown; uid: string; issues: string[] | null | undefined; isDone: boolean }
    | undefined
  >(undefined);
  if (lastStart.current?.store !== formContext.store || lastStart.current.uid !== widget.uid) {
    lastStart.current = {
      store: formContext.store,
      uid: widget.uid,
      issues: formContext.store.getState().injectedValidations[widget.path],
      isDone: false,
    };
  }
  useBrowserLayoutEffect(() => {
    const start = lastStart.current;
    if (start && !start.isDone) {
      start.isDone = true;
      endErrorOfLostText(formContext.store, widget.path, start.issues);
    }
  }, [formContext, widget]);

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
      formContext.callFromWidget(() => {
        const currentWidget = latestWidget.current;
        formContext.store.dispatch({
          type: 'SET_WIDGET_DATA',
          payload: { path: currentWidget.path, data: newValue },
        });
        formContext.emitEvent('change', currentWidget);
      });
    },
    [latestWidget, formContext],
  );

  const onRowRemoved = useCallback(
    (newRows: T, index: number) => {
      formContext.callFromWidget(() => {
        const { path } = latestWidget.current;
        formContext.store.dispatch({
          type: 'SET_WIDGET_DATA',
          payload: { path, data: newRows, rowChange: { type: 'removed', index } },
        });
        formContext.emitEvent('change', latestWidget.current);
      });
    },
    [latestWidget, formContext],
  );

  const onFilter = useCallback(
    (filterText: string) => {
      formContext.callFromWidget(() =>
        formContext.emitEvent('filter', latestWidget.current, filterText),
      );
    },
    [latestWidget, formContext],
  );

  const injectValidationIssues = useCallback(
    (issues: string[] | null) => {
      formContext.callFromWidget(() =>
        formContext.store.dispatch({
          type: 'INJECT_VALIDATION_ISSUES',
          payload: { path: latestWidget.current.path, issues, reportedByWidget: true },
        }),
      );
    },
    [latestWidget, formContext],
  );

  const onBlur = useCallback(() => {
    formContext.callFromWidget(() => {
      const currentWidget = latestWidget.current;
      formContext.store.dispatch({
        type: 'ATTEMPT_VALIDATION',
        payload: { reason: 'blur', path: currentWidget.path, uid: currentWidget.uid },
      });
      formContext.emitEvent('blur', currentWidget);
    });
  }, [formContext, latestWidget]);

  return {
    uid: widget.uid,
    formName: ids.formName,
    domId: ids.domId,
    templateData,
    onValueChanged,
    onRowRemoved,
    onFilter,
    onBlur,
    injectValidationIssues,
  };
}
