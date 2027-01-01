import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { widgetErrorContent } from '@golemui/apps/internals';
import type { FormWidget } from '@golemui/core';
import { AppViewContext } from './app-view-context';

/**
 * The error view of one widget of an app component with no `widgetErrorView`. It is no live region: a
 * page with ten broken widgets would interrupt a screen reader ten times.
 */
@Component({
  selector: 'gui-default-widget-error-view',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @let shown = content();
    <div class="gui-app-widget-error">
      <p>{{ shown.text }}</p>
      @if (shown.detail !== undefined) {
        <pre>{{ shown.detail }}</pre>
      }
    </div>
  `,
})
export class DefaultWidgetErrorViewComponent {
  error = input.required<Error>();
  widget = input.required<FormWidget<string>>();

  private readonly texts = inject(AppViewContext).texts;
  protected content = computed(() => widgetErrorContent(this.error(), this.widget(), this.texts()));
}
