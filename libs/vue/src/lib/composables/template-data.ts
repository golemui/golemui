import { type FormWidget, type WidgetViewModel } from '@golemui/core';
import { assertNoPropCollisions } from '@golemui/core/internals';
import { type Ref } from 'vue';

export type WithFlattenedProps<
  F extends FormWidget<string>,
  ExtraProps extends FormWidget<string>['props'],
> = F & ExtraProps & { lang: string; deps: Record<string, unknown> };

/**
 * Writes one view-model emission into a templateData ref: the calculated widget flattened with
 * its props (props win), plus the extra fields the caller reads from the view model. Each value is
 * built from the emission alone, so a prop that a new definition removes is gone.
 *
 * A hidden widget has no calculated widget, so that part is skipped and the last visible values
 * stay. A widget with an error and no computed values has no calculated widget too. Extra fields
 * are always merged.
 *
 * @param templateData - The ref handed to the component.
 * @param viewModel - The emission to write.
 * @param deps - Form context dependencies, read in templates as `deps`.
 * @param extraFields - Per-kind fields, such as `value` and `errors` for an input.
 */
export function applyViewModelToTemplateData<TemplateData extends Record<string, any>>(
  templateData: Ref<TemplateData>,
  viewModel: WidgetViewModel,
  deps: Record<string, unknown>,
  extraFields?: (viewModel: WidgetViewModel) => Record<string, unknown>,
): void {
  let next: Record<string, any>;
  const calculatedWidget = viewModel.widget;
  if (calculatedWidget === undefined) {
    next = { ...templateData.value };
  } else {
    const obj = {
      ...calculatedWidget,
      lang: viewModel.lang,
      deps,
    };
    assertNoPropCollisions(
      calculatedWidget.uid,
      calculatedWidget.props,
      obj,
      calculatedWidget.kind,
    );
    next = { ...obj, ...calculatedWidget.props };
  }
  if (extraFields) {
    Object.assign(next, extraFields(viewModel));
  }
  templateData.value = next as TemplateData;
}
