import { type DisplayWidget, type WidgetExtraProps, widgetViewModel$ } from '@golemui/core';
import { toDomId } from '@golemui/core/internals';
import { onScopeDispose, ref, type Ref } from 'vue';
import { endWithServerRender } from '../end-with-server-render.js';
import { useVueFormContext } from '../provideFormContext.js';
import { useLatestWidget } from './latest-widget.js';
import { applyViewModelToTemplateData, type WithFlattenedProps } from './template-data.js';

// The computed widget of a display has no `on`. A component sends the click with `onClick` or
// `emitClick`.
type DisplayTemplateWidget = Omit<DisplayWidget<string>, 'on'>;

export interface UseDisplayWidgetReturn<ExtraProps extends WidgetExtraProps<'display'>> {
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
  templateData: Ref<WithFlattenedProps<DisplayTemplateWidget, ExtraProps>>;
  /** Emits the `click` event of the widget, with no detail. */
  onClick: () => void;
  /**
   * Emits `click` with a detail, such as the key of the row that the user clicked. `onClick` takes
   * no detail, so a DOM event bound to it never ends up in the form event.
   */
  emitClick: (detail?: unknown) => void;
}

export function useDisplayWidget<
  ExtraProps extends WidgetExtraProps<'display'> = Record<string, any>,
>(widget: DisplayWidget<string>): UseDisplayWidgetReturn<ExtraProps> {
  const formContext = useVueFormContext();
  // A new definition can give this widget a new object: events use the latest.
  const latestWidget = useLatestWidget(widget);
  const uid = ref(widget.uid);
  const templateData = ref({}) as Ref<WithFlattenedProps<DisplayTemplateWidget, ExtraProps>>;

  const viewModelSub = formContext.store.state$
    .pipe(widgetViewModel$(widget.uid))
    .subscribe((viewModel) => {
      applyViewModelToTemplateData(templateData, viewModel, formContext.dependencies);
    });
  endWithServerRender(formContext, viewModelSub);

  // A component can keep a click function after its scope is disposed, for example in a timer.
  // A display that the form removed sends nothing.
  let disposed = false;

  onScopeDispose(() => {
    disposed = true;
    viewModelSub.unsubscribe();
  });

  const emitClick = (detail?: unknown) => {
    if (disposed) {
      return;
    }
    formContext.emitEvent('click', latestWidget(), detail);
  };

  const onClick = () => emitClick();

  return {
    uid,
    formName: formContext.formName,
    domId: toDomId(formContext.formName, widget.uid),
    templateData,
    onClick,
    emitClick,
  };
}
