import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import type { FormWidget } from '@golemui/core';

/**
 * The custom fallback of the widget errors page. The form sets the inputs `error` and `widget`
 * with `setInput`.
 */
@Component({
  selector: 'app-custom-widget-error-fallback',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="custom-widget-error" role="alert">
      The widget <strong>{{ widget().uid }}</strong> is not available. Code: {{ code() }}
    </div>
  `,
  styles: [
    `
      .custom-widget-error {
        padding: 0.5rem 0.75rem;
        border-left: 4px solid #b45309;
        border-radius: 4px;
        background: #fffbeb;
        color: #92400e;
      }
    `,
  ],
})
export class CustomWidgetErrorFallbackComponent {
  error = input.required<Error>();
  widget = input.required<FormWidget<string>>();

  // The `code` of the `WidgetError` in `error.cause`, or `none` for a widget that threw while it
  // rendered.
  protected code = computed(() => {
    const cause = (this.error() as { cause?: unknown }).cause;
    if (typeof cause === 'object' && cause !== null && 'code' in cause) {
      return String(cause.code);
    }
    return 'none';
  });
}
