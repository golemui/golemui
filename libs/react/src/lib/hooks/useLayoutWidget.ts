import { type FormWidget, type LayoutWidget, type WidgetExtraProps } from '@golemui/core';
import { useCallback } from 'react';
import { useReactFormContext } from '../ReactFormContext.js';
import { buildTemplateData, type WithFlattenedProps } from './internal/template-data.js';
import { useLatestWidget } from './internal/use-latest-widget.js';
import { useWidgetIds } from './internal/use-widget-ids.js';
import { useViewModelAccumulator, useWidgetViewModel } from './internal/use-widget-view-model.js';

// The children of the templateData are the visible children computed by the form, with indexed
// uids and paths. They are `[]` until the layout is first visible.
type LayoutTemplateData<ExtraProps extends WidgetExtraProps<'layout'>> = WithFlattenedProps<
  LayoutWidget<string, any, any, FormWidget<string>[]>,
  ExtraProps
>;

/**
 * The result of {@link useLayoutWidget}. The hook has a written return type, because TypeScript
 * writes the inferred type of `templateData` as `never` into the declaration file.
 */
export interface UseLayoutWidgetReturn<ExtraProps extends WidgetExtraProps<'layout'>> {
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
  templateData: LayoutTemplateData<ExtraProps>;
  onChange: (detail: any) => void;
}

/**
 * Connects a layout widget to its form.
 *
 * @typeParam ExtraProps - The props of the widget.
 * @param widget - The widget of the form definition.
 * @returns The data to render and the functions that report what the user does.
 */
export function useLayoutWidget<ExtraProps extends WidgetExtraProps<'layout'>>(
  widget: LayoutWidget<string>,
): UseLayoutWidgetReturn<ExtraProps> {
  const { formContext } = useReactFormContext();
  const ids = useWidgetIds(formContext, widget.uid);

  const viewModel = useWidgetViewModel(formContext.store, widget.uid);
  const templateData = useViewModelAccumulator<LayoutTemplateData<ExtraProps>>(
    viewModel,
    (previous, currentViewModel) =>
      buildTemplateData(
        // A layout hidden at mount renders no child, and `children` is still an array.
        previous ?? ({ children: [] } as unknown as LayoutTemplateData<ExtraProps>),
        currentViewModel,
        formContext.dependencies,
        (vm) =>
          // Keep the last children while hidden, otherwise the layout renders empty.
          vm.widget !== undefined ? { children: vm.children } : {},
      ),
  );

  // `onChange` reads the widget of the last render. So it stays the same function when a new
  // definition gives the widget a new object.
  const latestWidget = useLatestWidget(widget);

  const onChange = useCallback(
    (detail: any) => {
      formContext.emitEvent('change', latestWidget.current, detail);
    },
    [latestWidget, formContext],
  );

  return {
    uid: widget.uid,
    formName: ids.formName,
    domId: ids.domId,
    templateData,
    onChange,
  };
}
