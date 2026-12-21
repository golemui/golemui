import { Injectable, signal } from '@angular/core';
import {
  type FormWidget,
  type LayoutTemplateData,
  type LayoutWidget,
  type WidgetExtraProps,
} from '@golemui/core';
import { BaseWidgetAdapter } from './base-widget.adapter';

@Injectable()
export class LayoutWidgetAdapter<
  ExtraProps extends WidgetExtraProps<'layout'>,
> extends BaseWidgetAdapter<LayoutWidget> {
  // `children` is a field of the engine, never a prop.
  templateData = signal<LayoutTemplateData & Omit<ExtraProps, 'children'>>({
    children: [] as FormWidget<string>[],
  } as LayoutTemplateData & Omit<ExtraProps, 'children'>);

  init(widget: LayoutWidget) {
    this.setWidget(widget);

    // Set initial templateData
    this.templateData.update((current) => ({
      ...current,
      ...this.widget.props,
    }));

    this.templateDataUpdater(this.templateData, (viewModel) =>
      // Keep the last children while hidden, an empty flash would be visible otherwise.
      viewModel.widget !== undefined ? { children: viewModel.children } : {},
    );
  }

  onChange<T>(detail?: T) {
    if (!this.belongsToCurrentForm()) {
      return;
    }
    this.context.emitEvent('change', this.widget, detail);
  }
}
