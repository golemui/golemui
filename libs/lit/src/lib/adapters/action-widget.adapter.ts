import type { ActionWidget, ActionWidgetTemplateData, WidgetExtraProps } from '@golemui/core';
import { createContext } from '@lit/context';
import { BaseWidgetAdapter } from './base-widget.adapter.js';

export const actionContext = createContext<ActionWidgetAdapter<any>>('guiActionWidgetAdapter');

export class ActionWidgetAdapter<
  ExtraProps extends WidgetExtraProps<'action'>,
> extends BaseWidgetAdapter<ActionWidget> {
  override templateData = {} as ActionWidgetTemplateData & ExtraProps;

  init(widget: ActionWidget) {
    this.setWidget(widget);
    this.setTemplateData({
      label: this.widget.label,
      icon: (this.widget.props as any)?.icon,
      iconPosition: (this.widget.props as any)?.iconPosition,
    });

    this.templateDataUpdater((viewModel) => ({
      invalid: viewModel.formInvalid,
    }));

    // A server render must not run consumer event handlers. The guard checks the document
    // global, not lit's isServer: the jsdom specs load the node build, where isServer is true.
    if (typeof document !== 'undefined' && this.shouldEmitLoad()) {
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
