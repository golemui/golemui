import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  inject,
  input,
  type OnInit,
  signal,
  type Type,
} from '@angular/core';
import {
  type AppViewSurface,
  loadSurfaceWidgets,
  pageErrorContent,
  type WidgetLoad,
} from '@golemui/apps/internals';
import type { FormInitConfig, WithWidget } from '@golemui/core';
import { FormCoreComponent } from '../form/form.component';
import { AppErrorViewDirective } from './app-error-view.directive';
import { AppViewContext } from './app-view-context';
import { DefaultWidgetErrorViewComponent } from './default-widget-error-view.component';

/**
 * The boundary of the form of a page. The page draws its error beside the form, and with the default
 * boundary the user would see two of them.
 */
@Component({
  selector: 'gui-no-health-boundary',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: '',
})
class NoHealthBoundaryComponent {
  /** The form sets it. */
  health = input<unknown>();
}

/**
 * Draws a page or dialog with its error view. The app component creates a new one for another
 * `surface.key`, so its load is for one page or dialog.
 */
@Component({
  selector: 'gui-app-surface',
  standalone: true,
  imports: [AppErrorViewDirective, FormCoreComponent],
  templateUrl: './app-surface.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'gui-app-part' },
})
export class AppSurfaceComponent implements OnInit {
  surface = input.required<AppViewSurface>();

  protected readonly context = inject(AppViewContext);
  // Not read again: the form can send an event while another runtime takes its place.
  protected readonly runtimeView = this.context.runtimeView();
  protected readonly noBoundary = NoHealthBoundaryComponent;
  protected readonly defaultWidgetErrorView = DefaultWidgetErrorViewComponent;

  protected error = computed(() =>
    pageErrorContent(this.surface().view.health, this.context.texts()),
  );
  // The bundle has untyped loaders. The ones of this widget set give Angular components.
  protected config = computed(
    () => this.context.form().initConfig as FormInitConfig<Type<WithWidget>>,
  );
  protected isReady = signal(false);

  private load: WidgetLoad | undefined;

  constructor() {
    let endWait: (() => void) | undefined;
    // It never runs on a server, so a server render loads nothing.
    afterNextRender(() => {
      endWait = this.load?.whenReady(() => this.isReady.set(true));
    });
    inject(DestroyRef).onDestroy(() => endWait?.());
  }

  ngOnInit(): void {
    // New loaders of the host start no new load: with a loader that is new in each check, the page
    // would never appear.
    this.load = loadSurfaceWidgets(this.surface().view, this.config().widgetLoaders);
    this.isReady.set(this.load.ready);
  }
}
