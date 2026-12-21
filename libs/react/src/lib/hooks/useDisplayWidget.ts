import { type DisplayWidget, type WidgetExtraProps } from '@golemui/core';
import { useCallback } from 'react';
import { useReactFormContext } from '../ReactFormContext.js';
import { buildTemplateData, type WithFlattenedProps } from './internal/template-data.js';
import { useLatestWidget } from './internal/use-latest-widget.js';
import { useWidgetIds } from './internal/use-widget-ids.js';
import { useViewModelAccumulator, useWidgetViewModel } from './internal/use-widget-view-model.js';

// The computed widget of a display has no `on`. A component sends the click with `onClick` or
// `emitClick`.
type DisplayTemplateWidget = Omit<DisplayWidget<string>, 'on'>;

export function useDisplayWidget<ExtraProps extends WidgetExtraProps<'display'>>(
  widget: DisplayWidget<string>,
) {
  const { formContext } = useReactFormContext();
  const ids = useWidgetIds(formContext, widget.uid);

  const viewModel = useWidgetViewModel(formContext.store, widget.uid);
  const templateData = useViewModelAccumulator<
    WithFlattenedProps<DisplayTemplateWidget, ExtraProps>
  >(viewModel, (previous, currentViewModel) =>
    buildTemplateData(
      previous ?? ({} as WithFlattenedProps<DisplayTemplateWidget, ExtraProps>),
      currentViewModel,
      formContext.dependencies,
    ),
  );

  // The functions below read the widget of the last render. So each one stays the same function
  // when a new definition gives the widget a new object.
  const latestWidget = useLatestWidget(widget);

  const onClick = useCallback(() => {
    formContext.emitEvent('click', latestWidget.current);
  }, [latestWidget, formContext]);

  /**
   * Emits `click` with a detail, such as the key of the row that the user clicked. `onClick` takes
   * no detail, so a DOM event handed to it never ends up in the form event.
   */
  const emitClick = useCallback(
    (detail?: unknown) => {
      formContext.emitEvent('click', latestWidget.current, detail);
    },
    [latestWidget, formContext],
  );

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
    onClick,
    emitClick,
  };
}
