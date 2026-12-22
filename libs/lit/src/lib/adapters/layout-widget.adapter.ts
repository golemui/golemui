import { type LayoutTemplateData, type LayoutWidget, type WidgetExtraProps } from '@golemui/core';
import { createContext } from '@lit/context';
import { BaseWidgetAdapter } from './base-widget.adapter.js';

export const layoutContext = createContext<LayoutWidgetAdapter<any>>('guiLayoutWidgetAdapter');

export class LayoutWidgetAdapter<
  ExtraProps extends WidgetExtraProps<'layout'>,
> extends BaseWidgetAdapter<LayoutWidget> {
  // `children` is a field of the engine, never a prop.
  override templateData = {} as LayoutTemplateData & Omit<ExtraProps, 'children'>;

  init(widget: LayoutWidget) {
    this.setWidget(widget);

    // Raw props seed: a widget hidden at init renders these until its first visible emission.
    // `children` is an array from the start, so a layout hidden at mount can map it.
    this.setTemplateData({
      children: [],
      ...this.widget.props,
    });

    this.templateDataUpdater((viewModel) =>
      // A hidden widget's view model has empty children, keep the last visible ones.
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
