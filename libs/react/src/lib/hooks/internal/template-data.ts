import { type FormWidget, type WidgetViewModel } from '@golemui/core';
import { assertNoPropCollisions } from '@golemui/core/internals';

export type WithFlattenedProps<
  F extends FormWidget<string>,
  ExtraProps extends FormWidget<string>['props'],
> = F & ExtraProps & { lang: string; deps: Record<string, unknown> };

/**
 * Builds the templateData of one view-model emission: the calculated widget flattened with its
 * props (props win), plus the extra fields the calling hook reads from the view model.
 * Pure, so the hooks can call it inside a setState updater.
 *
 * The templateData of a visible widget has no key of the emission before. So a key that the
 * calculated widget and its props do not have any more is not in the templateData, for example a
 * prop that a new definition removes.
 *
 * A hidden widget has no calculated widget, so the last visible values stay.
 * A widget with an error and no computed values has none too.
 * Extra fields are always applied.
 *
 * @param previous - The templateData of the emission before.
 * @param viewModel - The emission to build the templateData for.
 * @param deps - Form context dependencies, read in components as `deps`.
 * @param extraFields - Per-kind fields, such as `rows` for a repeater.
 * @returns A new templateData object.
 */
export function buildTemplateData<TemplateData extends Record<string, any>>(
  previous: TemplateData,
  viewModel: WidgetViewModel,
  deps: Record<string, unknown>,
  extraFields?: (viewModel: WidgetViewModel) => Record<string, unknown>,
): TemplateData {
  const calculatedWidget = viewModel.widget;
  let next: Record<string, any>;
  if (calculatedWidget === undefined) {
    next = { ...previous };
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
  return next as TemplateData;
}
