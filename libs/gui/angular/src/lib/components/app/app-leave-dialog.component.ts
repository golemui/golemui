import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  CUSTOM_ELEMENTS_SCHEMA,
  type ElementRef,
  input,
  viewChild,
} from '@angular/core';
import type { AppLeaveDialogInputs } from '@golemui/angular';
import type { GuiButton } from '@golemui/gui-components';
import { AppDialogComponent } from './app-dialog.component';

/** The question about unsaved changes of a running app. */
@Component({
  selector: 'gui-app-leave-dialog',
  standalone: true,
  imports: [AppDialogComponent],
  schemas: [CUSTOM_ELEMENTS_SCHEMA],
  templateUrl: './app-leave-dialog.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'gui-app-part' },
})
export class AppLeaveDialogComponent {
  titleId = input.required<string>();
  texts = input.required<AppLeaveDialogInputs['texts']>();
  onAnswer = input.required<AppLeaveDialogInputs['onAnswer']>();

  protected textId = computed(() => `${this.titleId()}-text`);
  protected stay = () => this.onAnswer()('stay');
  private stayButton = viewChild<ElementRef<GuiButton>>('stayButton');

  constructor() {
    afterNextRender(() => {
      import('./app-dialog-elements').then(
        ({ focusFirstButton }) => {
          const button = this.stayButton()?.nativeElement;
          return button && focusFirstButton(button);
        },
        // `AppDialogComponent` closes the dialog after this error.
        () => undefined,
      );
    });
  }
}
