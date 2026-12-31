import { NgTemplateOutlet } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  CUSTOM_ELEMENTS_SCHEMA,
  input,
  type TemplateRef,
} from '@angular/core';

/** The dialog of a running app. */
@Component({
  selector: 'gui-app-dialog',
  standalone: true,
  imports: [NgTemplateOutlet],
  schemas: [CUSTOM_ELEMENTS_SCHEMA],
  templateUrl: './app-dialog.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'gui-app-part' },
})
export class AppDialogComponent {
  titleId = input.required<string>();
  title = input.required<string>();
  content = input.required<TemplateRef<unknown>>();
  onClose = input.required<() => void>();
  /** The DOM id of the text of an alert dialog. With none, the dialog is no alert dialog. */
  alertTextId = input<string | undefined>();

  constructor() {
    // Loaded at the first dialog, so a page with no dialog does not load the code of the elements.
    import('./app-dialog-elements').catch((error: unknown) => {
      // The user never sees the dialog, and the runtime would wait for its end.
      console.error(error);
      this.onClose()();
    });
  }

  protected onToggle(event: Event): void {
    // A widget in the dialog, such as an accordion, sends the same event.
    if (event.target === event.currentTarget) {
      event.stopPropagation();
      const { detail } = event as CustomEvent<{ open: boolean }>;
      if (!detail.open) {
        this.onClose()();
      }
    }
  }
}
