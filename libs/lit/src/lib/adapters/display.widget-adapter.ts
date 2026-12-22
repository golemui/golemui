import type { DisplayWidget, DisplayWidgetTemplateData, WidgetExtraProps } from '@golemui/core';
import { createContext } from '@lit/context';
import { BaseWidgetAdapter } from './base-widget.adapter.js';

export const displayWidgetContext =
  createContext<DisplayWidgetAdapter<any>>('guiDisplayWidgetAdapter');

export class DisplayWidgetAdapter<
  ExtraProps extends WidgetExtraProps<'display'>,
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
   * Emits `click` of the widget, with no detail. It takes no argument, so a DOM event handed to it
   * never ends up in the form event.
   */
  onClick() {
    this.emitClick();
  }

  /**
   * Emits `click` of the widget with a detail.
   *
   * @param detail - The `detail` of the form event, such as the key of the row that the user
   *   clicked.
   */
  emitClick(detail?: unknown) {
    if (!this.belongsToCurrentForm()) {
      return;
    }
    this.context.emitEvent('click', this.widget, detail);
  }
}
