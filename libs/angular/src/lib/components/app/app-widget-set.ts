import type { TemplateRef, Type } from '@angular/core';
import type { AppRootParts, AppTexts } from '@golemui/apps/internals';
import type { AngularWidgetSet } from '../form/widget-set-form.component';
import type { SignalOrValue } from '../item-renderers/item-renderer';
import type { WidgetErrorFallback } from '../widget-error-fallback/widget-error-fallback.component';

/**
 * The component that the user sees for a page or dialog that has an error. The app component sets one
 * input with `setInput`, so the component must declare it:
 *
 * - `health`: the `AppHealth` of the page. With no `code`, or with a code from 1000, its `message` is
 *   the one that the host gave to `setError`. With a smaller code it is for a developer.
 *
 * The form stays in the document beside it, so the typed text is there again when the error ends.
 * When the component throws while Angular creates it or gives it a health, the user sees the box of
 * GolemUI. When it draws nothing, the user sees no reason why the page is hidden or does not react.
 *
 * @example
 * ```ts
 * @Component({
 *   selector: 'app-page-error',
 *   template: `<p role="alert">{{ text() }}</p>`,
 * })
 * class PageErrorComponent {
 *   health = input.required<AppHealth>();
 *   text = computed(() =>
 *     (this.health().code ?? 1000) >= 1000 ? this.health().message : 'Please try later.',
 *   );
 * }
 * ```
 */
export type AppErrorView = Type<unknown>;

/** The component that the user sees in the place of one widget that has an error. */
export type WidgetErrorView = WidgetErrorFallback;

/** The inputs of the part `dialog` of an {@link AppWidgetSet}. */
export interface AppDialogInputs {
  /** The DOM id for the element of the title. */
  titleId: string;
  title: string;
  /** The widgets of the dialog. It needs no context. */
  content: TemplateRef<unknown>;
  /**
   * Call it when the user closed the dialog, for example with Escape. A call after the app component
   * closed the dialog does nothing.
   */
  onClose: () => void;
}

/** The inputs of the part `leaveDialog` of an {@link AppWidgetSet}. */
export interface AppLeaveDialogInputs {
  /** The DOM id for the element of the title. */
  titleId: string;
  texts: AppTexts;
  /** Call it with the answer of the user. Escape is the answer `stay`. As `onClose`, it can come late. */
  onAnswer: (answer: 'leave' | 'stay') => void;
}

/** A component that declares each input, with `input()` or with `@Input()`. */
type ComponentWithInputs<Inputs> = Type<{ [Name in keyof Inputs]: SignalOrValue<Inputs[Name]> }>;

/**
 * What the app component needs of a widget set: its widgets, and the parts that draw with them.
 *
 * Each of the two dialogs has a native `<dialog>` with the `titleId` in `aria-labelledby`. The app
 * component finds it by this id, and closes it when the runtime closes the dialog.
 */
export type AppWidgetSet = AngularWidgetSet<any> &
  AppRootParts & {
    /** Draws an open modal dialog with a title. It has the inputs {@link AppDialogInputs}. */
    dialog: ComponentWithInputs<AppDialogInputs>;
    /**
     * Draws the question about unsaved changes as an open alert dialog, with the first focus on the
     * button that keeps the page. It has the inputs {@link AppLeaveDialogInputs}.
     */
    leaveDialog: ComponentWithInputs<AppLeaveDialogInputs>;
  };
