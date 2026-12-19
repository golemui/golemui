import type { DisplayWidget, DisplayWidgetTemplateData } from '@golemui/core';
import { createContext } from '@lit/context';
import { BaseWidgetAdapter } from './base-widget.adapter.js';

export const displayWidgetContext =
  createContext<DisplayWidgetAdapter<any>>('guiDisplayWidgetAdapter');

export class DisplayWidgetAdapter<
  ExtraProps extends Record<string, any>,
> extends BaseWidgetAdapter<DisplayWidget> {
  override templateData = {} as DisplayWidgetTemplateData & ExtraProps;

  init(widget: DisplayWidget) {
    this.setWidget(widget);

    // Raw props seed: a widget hidden at init renders these until its first visible emission.
    this.setTemplateData({
      ...this.widget.props,
    });

    this.templateDataUpdater();
  }

  /**
   * Emits `click` of the widget.
   *
   * @param detail - The `detail` of the form event, such as the key of the row that the user
   *   clicked.
   */
  click(detail?: unknown) {
    if (!this.belongsToCurrentForm()) {
      return;
    }
    this.context.emitEvent('click', this.widget, detail);
  }
}
