import { Injectable, signal } from '@angular/core';
import type { DisplayWidget, DisplayWidgetTemplateData } from '@golemui/core';
import { BaseWidgetAdapter } from './base-widget.adapter';

@Injectable()
export class DisplayWidgetAdapter<
  ExtraProps extends Record<string, any>,
> extends BaseWidgetAdapter<DisplayWidget> {
  templateData = signal<DisplayWidgetTemplateData & ExtraProps>(
    {} as DisplayWidgetTemplateData & ExtraProps,
  );

  init(widget: DisplayWidget) {
    this.setWidget(widget);

    // Set initial templateData
    this.templateData.update((current) => ({
      ...current,
      ...this.widget.props,
    }));

    this.templateDataUpdater(this.templateData);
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
