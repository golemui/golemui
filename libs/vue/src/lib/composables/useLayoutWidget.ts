import {
  type FormWidget,
  type LayoutWidget,
  type WidgetExtraProps,
  widgetViewModel$,
} from '@golemui/core';
import { toDomId } from '@golemui/core/internals';
import { onScopeDispose, ref, type Ref } from 'vue';
import { endWithServerRender } from '../end-with-server-render.js';
import { useVueFormContext } from '../provideFormContext.js';
import { useLatestWidget } from './latest-widget.js';
import { applyViewModelToTemplateData, type WithFlattenedProps } from './template-data.js';

export interface UseLayoutWidgetReturn<ExtraProps extends WidgetExtraProps<'layout'>> {
  uid: Ref<string>;
  /**
   * The form's `formName`. Every DOM id the widget renders starts with it, so two forms on one
   * page never share an id: pass it as `idPrefix` to GolemUI Components.
   */
  formName: string;
  /**
   * The widget uid behind the form's name: the DOM id of the widget's control, which the ids of
   * its other parts extend (`${domId}_label`, `${domId}-list`). Computed once, when the widget sets
   * up.
   */
  domId: string;
  /**
   * Its `children` are the visible children computed by the form, with indexed uids and paths.
   * They are `[]` until the layout is first visible.
   */
  templateData: Ref<
    WithFlattenedProps<LayoutWidget<string, any, any, FormWidget<string>[]>, ExtraProps>
  >;
  onChange: (detail: any) => void;
}

export function useLayoutWidget<
  ExtraProps extends WidgetExtraProps<'layout'> = Record<string, any>,
>(widget: LayoutWidget<string>): UseLayoutWidgetReturn<ExtraProps> {
  const formContext = useVueFormContext();
  // A new definition can give this widget a new object: events use the latest.
  const latestWidget = useLatestWidget(widget);
  const uid = ref(widget.uid);
  // A layout hidden at mount renders no child, and `children` is still an array.
  const templateData = ref({ children: [] }) as UseLayoutWidgetReturn<ExtraProps>['templateData'];

  const viewModelSub = formContext.store.state$
    .pipe(widgetViewModel$(widget.uid))
    .subscribe((viewModel) => {
      applyViewModelToTemplateData(templateData, viewModel, formContext.dependencies, (vm) =>
        // Keep the last children while hidden, otherwise the layout renders empty.
        vm.widget !== undefined ? { children: vm.children } : {},
      );
    });
  endWithServerRender(formContext, viewModelSub);

  // Same teardown race as `useInputWidget`.
  let disposed = false;

  onScopeDispose(() => {
    disposed = true;
    viewModelSub.unsubscribe();
  });

  const onChange = (detail: any) => {
    if (disposed) return;
    formContext.emitEvent('change', latestWidget(), detail);
  };

  return {
    uid,
    formName: formContext.formName,
    domId: toDomId(formContext.formName, widget.uid),
    templateData,
    onChange,
  };
}
