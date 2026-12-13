import { Component, computed, input } from '@angular/core';
import { type FormWidget } from '@golemui/core';
import { CUSTOM_WIDGET_ERROR_CLASS, customWidgetErrorContent } from '@golemui/ui-testing';

/** The custom fallback of the shared tests: the code of the widget error and `<uid>: <message>`. */
@Component({
  standalone: true,
  selector: 'gui-custom-widget-error-fallback',
  template: `<div [class]="className" [attr.data-code]="content().code">{{ content().text }}</div>`,
})
export class CustomWidgetErrorFallbackComponent {
  error = input.required<Error>();
  widget = input.required<FormWidget<string>>();

  protected readonly className = CUSTOM_WIDGET_ERROR_CLASS;
  protected content = computed(() => customWidgetErrorContent(this.error(), this.widget().uid));
}
