import { type ActionWidget, type WidgetExtraProps } from '@golemui/core';
import { useCallback, useEffect, useRef } from 'react';
import { useReactFormContext } from '../ReactFormContext.js';
import { buildTemplateData, type WithFlattenedProps } from './internal/template-data.js';
import { useLatestWidget } from './internal/use-latest-widget.js';
import { useWidgetIds } from './internal/use-widget-ids.js';
import { useViewModelAccumulator, useWidgetViewModel } from './internal/use-widget-view-model.js';

type ActionTemplateData<ExtraProps extends WidgetExtraProps<'action'>> = WithFlattenedProps<
  ActionWidget<string>,
  ExtraProps
> & { invalid?: boolean };

export function useActionWidget<ExtraProps extends WidgetExtraProps<'action'>>(
  widget: ActionWidget<string>,
) {
  const { formContext } = useReactFormContext();
  const ids = useWidgetIds(formContext, widget.uid);

  const viewModel = useWidgetViewModel(formContext.store, widget.uid);
  const templateData = useViewModelAccumulator<ActionTemplateData<ExtraProps>>(
    viewModel,
    (previous, currentViewModel) =>
      buildTemplateData(
        previous ?? ({} as ActionTemplateData<ExtraProps>),
        currentViewModel,
        formContext.dependencies,
        (vm) => ({ invalid: vm.formInvalid }),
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

  const onClick = useCallback(() => {
    formContext.emitEvent('click', latestWidget.current);
  }, [latestWidget, formContext]);

  /**
   * Emits `click` with a detail, such as the value of the item picked in a menu. `onClick` takes
   * no detail, so a DOM event handed to it never ends up in the form event.
   */
  const emitClick = useCallback(
    (detail?: unknown) => {
      formContext.emitEvent('click', latestWidget.current, detail);
    },
    [latestWidget, formContext],
  );

  /**
   * Validates the whole form and emits the submit event when the form is valid and its health is
   * `ok`. Does nothing unless the widget's `actionType` is `submit`, like a DOM button of type
   * `button`.
   *
   * A widget calls it after `onClick` when the host has no form element to submit. In the DOM
   * the form element already submits, so a DOM button only needs `onClick`.
   */
  const onSubmit = useCallback(() => {
    if (latestWidget.current.actionType !== 'submit') {
      return;
    }
    formContext.emitSubmitEvent();
  }, [latestWidget, formContext]);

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
    onSubmit,
  };
}
