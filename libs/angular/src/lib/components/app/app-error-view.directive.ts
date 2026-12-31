import {
  type ComponentRef,
  Directive,
  inject,
  input,
  type OnChanges,
  signal,
  type SimpleChanges,
  ViewContainerRef,
} from '@angular/core';
import type { AppHealth } from '@golemui/apps/runtime';
import type { AppErrorView } from './app-widget-set';

/**
 * Draws the error view of the host. An error of a component ends the check of the complete web page,
 * so this directive catches the errors of the first draw and of each new health.
 */
@Directive({
  selector: '[guiAppErrorView]',
  standalone: true,
  exportAs: 'guiAppErrorView',
})
export class AppErrorViewDirective implements OnChanges {
  guiAppErrorView = input.required<AppErrorView | undefined>();
  health = input.required<AppHealth>();

  private readonly container = inject(ViewContainerRef);
  private ownView: ComponentRef<unknown> | undefined;

  /** `false` when the host has no view, or when it threw. The user must see another text then. */
  readonly isShown = signal(false);

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['guiAppErrorView']) {
      this.remove();
    }
    const view = this.guiAppErrorView();
    if (!view) {
      return;
    }
    try {
      // Also after an error: another health gets a new try.
      this.ownView ??= this.container.createComponent(view);
      this.ownView.setInput('health', this.health());
      this.ownView.changeDetectorRef.detectChanges();
      this.isShown.set(true);
    } catch (error) {
      this.remove();
      console.error(error);
    }
  }

  private remove(): void {
    this.container.clear();
    this.ownView = undefined;
    this.isShown.set(false);
  }
}
