import { NgComponentOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, inject, input, type Type } from '@angular/core';
import { type FormWidget } from '@golemui/core';
import { AngularFormContext } from '../../context/form.context';

/**
 * The component that the form shows in the place of a widget with an error and no computed
 * values. The form sets two inputs with `setInput`, so the component must declare both:
 *
 * - `error`: an `Error`. Its `message` is the message of the widget error, and its `cause` is the
 *   `WidgetError` of the report.
 * - `widget`: the widget in whose place the fallback renders. Its `uid` is the key of the report
 *   entry.
 *
 * @example
 * ```ts
 * @Component({
 *   selector: 'app-widget-error',
 *   template: `<p>{{ widget().uid }} is not available: {{ error().message }}</p>`,
 * })
 * class WidgetErrorComponent {
 *   error = input.required<Error>();
 *   widget = input.required<FormWidget<string>>();
 * }
 * // <gui-form [config]="config" [widgetErrorFallback]="widgetErrorComponent" />
 * ```
 */
export type WidgetErrorFallback = Type<unknown>;

/**
 * Renders the fallback of one widget: the `widgetErrorFallback` component of the form, or the
 * default box. The widget directive creates it in the place of the component of the widget.
 */
@Component({
  selector: 'gui-widget-error-fallback',
  standalone: true,
  imports: [NgComponentOutlet],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (customFallback(); as customFallback) {
      <ng-container
        *ngComponentOutlet="customFallback; inputs: { error: error(), widget: widget() }"
      />
    } @else {
      <div class="gui-widget-error" role="alert" style="border: 1px solid red; padding: 4px">
        Component <code style="font-weight: bold">{{ widget().type }}[{{ widget().uid }}]</code>
        failed with:
        <p style="color: red; margin-top: 4px">
          <code>{{ error().message }}</code>
        </p>
      </div>
    }
  `,
})
export class WidgetErrorFallbackComponent {
  /** The error that the fallback shows. */
  error = input.required<Error>();
  /** The widget in whose place the fallback renders. */
  widget = input.required<FormWidget<string>>();

  protected customFallback = inject(AngularFormContext).widgetErrorFallback;
}
