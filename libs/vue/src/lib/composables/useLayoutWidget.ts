import { type FormWidget, type LayoutWidget, widgetViewModel$ } from '@golemui/core';
import { toDomId } from '@golemui/core/internals';
import { onScopeDispose, ref, type Ref } from 'vue';
import { useVueFormContext } from '../provideFormContext.js';
import { useLatestWidget } from './latest-widget.js';
import { applyViewModelToTemplateData, type WithFlattenedProps } from './template-data.js';

export interface UseLayoutWidgetReturn<ExtraProps extends Record<string, any>> {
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
  children: Ref<FormWidget<string>[]>;
  templateData: Ref<WithFlattenedProps<LayoutWidget<string>, ExtraProps>>;
  onChange: (detail: any) => void;
}

export function useLayoutWidget<ExtraProps extends Record<string, any> = Record<string, any>>(
  widget: LayoutWidget<string>,
): UseLayoutWidgetReturn<ExtraProps> {
  const formContext = useVueFormContext();
  // A new definition can give this widget a new object: events use the latest.
  const latestWidget = useLatestWidget(widget);
  const uid = ref(widget.uid);
  const children = ref<FormWidget<string>[]>([]) as Ref<FormWidget<string>[]>;
  const templateData = ref({}) as Ref<WithFlattenedProps<LayoutWidget<string>, ExtraProps>>;

  const viewModelSub = formContext.store.state$
    .pipe(widgetViewModel$(widget.uid))
    .subscribe((viewModel) => {
      // Keep the last children while hidden, otherwise the layout renders empty.
      if (viewModel.widget !== undefined) {
        children.value = viewModel.children;
      }
      applyViewModelToTemplateData(templateData, viewModel, formContext.dependencies);
    });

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
    children,
    templateData,
    onChange,
  };
}
