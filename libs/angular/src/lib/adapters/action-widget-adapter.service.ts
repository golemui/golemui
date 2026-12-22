import { Injectable, signal } from '@angular/core';
import type { ActionWidget, ActionWidgetTemplateData, WidgetExtraProps } from '@golemui/core';
import { BaseWidgetAdapter } from './base-widget.adapter';

@Injectable()
export class ActionWidgetAdapter<
  ExtraProps extends WidgetExtraProps<'action'>,
> extends BaseWidgetAdapter<ActionWidget> {
  templateData = signal<ActionWidgetTemplateData & ExtraProps>(
    {} as ActionWidgetTemplateData & ExtraProps,
  );

  init(widget: ActionWidget) {
    this.setWidget(widget);
    this.templateData.update((current) => ({
      ...current,
      label: this.widget.label as string,
    }));

    this.templateDataUpdater(this.templateData, (viewModel) => ({
      invalid: viewModel.formInvalid,
    }));

    if (this.isBrowser) {
      this.context.emitEvent('load', this.widget);
    }
  }

  /**
   * Emits `click` of the widget, with no detail. It takes no argument, so a DOM event handed to it
   * never ends up in the form event.
   */
  onClick() {
    this.emitClick();
  }

  /** Emits `click`, with a detail such as the value of the item picked in a menu. */
  emitClick(detail?: unknown) {
    if (!this.belongsToCurrentForm()) {
      return;
    }
    this.context.emitEvent('click', this.widget, detail);
  }
}
