import { isPlatformServer } from '@angular/common';
import {
  ChangeDetectorRef,
  type ComponentRef,
  Directive,
  type DoCheck,
  inject,
  input,
  type OnChanges,
  type OnDestroy,
  type OnInit,
  PLATFORM_ID,
  type SimpleChanges,
  type Type,
  ViewContainerRef,
} from '@angular/core';
import { type FormWidget, type WithWidget, errorCodes, formHealth } from '@golemui/core';
import {
  errorOfWidgetError,
  noWidgetErrorSource,
  toDomId,
  type WidgetErrorSource,
} from '@golemui/core/internals';
import { filter, skip, type Subscription, take } from 'rxjs';
import { ActionWidgetAdapter } from '../adapters/action-widget-adapter.service';
import { type BaseWidgetAdapter } from '../adapters/base-widget.adapter';
import { DisplayWidgetAdapter } from '../adapters/display-widget-adapter.service';
import { InputWidgetAdapter } from '../adapters/input-widget-adapter.service';
import { LayoutWidgetAdapter } from '../adapters/layout-widget-adapter.service';
import { WidgetErrorFallbackComponent } from '../components/widget-error-fallback/widget-error-fallback.component';
import { AngularFormContext } from '../context/form.context';

type FormStore = AngularFormContext<Type<WithWidget>>['store'];

// The adapters a widget component can provide. The directive hands a new widget object to the one
// that the component provides.
const adapterTypes: Type<BaseWidgetAdapter<any>>[] = [
  InputWidgetAdapter,
  ActionWidgetAdapter,
  DisplayWidgetAdapter,
  LayoutWidgetAdapter,
];

/**
 * What makes a widget keep its component when a new definition comes: the same uid, the same type
 * and, for an input, the same path.
 *
 * @param widget - A widget of the definition.
 * @returns A text that is the same for two widgets that keep one component.
 */
function widgetIdentity(widget: FormWidget<string>): string {
  return JSON.stringify(
    widget.kind === 'input' ? [widget.uid, widget.type, widget.path] : [widget.uid, widget.type],
  );
}

/**
 * Loads the component registered for the widget's type and creates it with the widget config.
 * Widgets inside a repeater row arrive with the row indexes already applied to `uid` and `path`
 * (the store expands repeater rows from the data), so no index handling happens here.
 *
 * A new widget object with the same uid, type and path (path for inputs only) goes to the
 * component that the directive shows, and to its adapter. Any other widget gets a new component.
 *
 * While the widget has an error and no computed values, the directive shows a fallback in the
 * place of the component, and creates no component. A layout or a repeater in that state renders
 * none of its children or rows.
 */
@Directive({
  selector: '[guiWidget]',
  standalone: true,
})
export class WidgetDirective implements OnChanges, OnInit, DoCheck, OnDestroy {
  widget = input.required<FormWidget<string>>();

  private formContext: AngularFormContext<Type<WithWidget>> = inject(AngularFormContext);
  private platformId = inject(PLATFORM_ID);
  private viewContainerRef = inject(ViewContainerRef);
  private changeDetectorRef = inject(ChangeDetectorRef);
  private componentRef: ComponentRef<WithWidget> | undefined;
  private fallbackRef: ComponentRef<WidgetErrorFallbackComponent> | undefined;
  // The loaded component class of the widget that the directive shows. The directive creates it
  // when the widget has no fallback.
  private component: Type<WithWidget> | undefined;
  // The store of the load that gave `component`, or `undefined` for a preloaded class. Only a
  // class that a load gave counts as a failed load when its creation throws.
  private storeOfLoad: FormStore | undefined;
  // The identity of the widget whose component the directive shows or loads.
  private identity: string | undefined;
  // Counts the loads, so a load that a newer widget replaced creates nothing.
  private loadRun = 0;
  private destroyed = false;
  // The errors of the widgets of the store that the directive started on. A new config gives the
  // form a new store and a new widget tree.
  private widgetErrorSource: WidgetErrorSource = noWidgetErrorSource;
  private followedUid: string | undefined;
  private stopFollowingWidgetError: () => void = () => undefined;
  // Set when the error of the widget changed. The next check renders the component or the
  // fallback, so they are created inside change detection.
  private widgetErrorChanged = false;
  // After a failed load: waits for the form health to change to ok.
  private healthAfterFailedLoad: Subscription | undefined;
  // Set when the form health changed to ok after a failed load. The next check loads again.
  private loadAgain = false;

  ngOnChanges(changes: SimpleChanges): void {
    const change = changes['widget'];
    if (change && !change.firstChange) {
      this.widgetChanged(this.widget());
    }
  }

  ngOnInit(): void {
    this.widgetErrorSource = this.formContext.widgetErrorSource;
    void this.show(this.widget());
  }

  ngDoCheck(): void {
    if (this.loadAgain) {
      this.loadAgain = false;
      this.widgetErrorChanged = false;
      void this.show(this.widget());
      return;
    }
    if (this.widgetErrorChanged) {
      this.widgetErrorChanged = false;
      this.render({ duringChangeDetection: true });
    }
  }

  ngOnDestroy() {
    this.destroyed = true;
    this.stopFollowingWidgetError();
    this.healthAfterFailedLoad?.unsubscribe();
  }

  private widgetChanged(widget: FormWidget<string>): void {
    if (widgetIdentity(widget) !== this.identity) {
      this.componentRef?.destroy();
      this.componentRef = undefined;
      this.fallbackRef = undefined;
      this.viewContainerRef.clear();
      void this.show(widget);
      return;
    }
    // A component that still loads takes the latest widget when it is created.
    if (this.componentRef) {
      this.handOver(this.componentRef, widget);
    }
    this.fallbackRef?.setInput('widget', widget);
  }

  private async show(widget: FormWidget<string>): Promise<void> {
    this.identity = widgetIdentity(widget);
    this.component = undefined;
    this.storeOfLoad = undefined;
    this.healthAfterFailedLoad?.unsubscribe();
    this.healthAfterFailedLoad = undefined;
    this.followWidgetError(widget.uid);
    const run = ++this.loadRun;
    // When the component is already preloaded, create it synchronously so it renders in
    // the same change detection pass. Server renders and hydration both depend on this.
    const preloaded = this.formContext.widgetRegistry.getIfLoaded(widget.type);
    if (preloaded) {
      this.component = preloaded;
      this.render();
      return;
    }
    if (isPlatformServer(this.platformId)) {
      console.warn(
        `[GolemUI] Widget "${widget.type}" was not preloaded; its server markup will be empty. ` +
          'Call preloadFormWidgets() before rendering.',
      );
    }
    // The fallback does not wait for the load.
    this.render();
    // A new config replaces the store of the same context during the load, and a failure of
    // this widget must not mark the newer form as errored.
    const store = this.formContext.store;
    let created: ComponentRef<unknown> | undefined;
    try {
      const component = await this.formContext.widgetRegistry.loadWidget(widget.type);
      // The directive can be destroyed, or get another widget, while the loader is still running.
      if (this.destroyed || run !== this.loadRun) {
        return;
      }
      this.component = component;
      this.storeOfLoad = store;
      created = this.render();
    } catch {
      // The form no longer shows a destroyed or replaced widget, so its failure is not a form
      // error.
      if (this.destroyed || run !== this.loadRun) {
        return;
      }
      this.handleFailedLoad(store, widget.type);
      return;
    }
    // Created outside change detection, the component's elements are already in the DOM with no
    // bindings, and a custom element would render once without its properties before the next
    // pass. Bind them before its first update. A template that throws still throws in this pass.
    created?.changeDetectorRef.detectChanges();
  }

  /**
   * Shows the fallback while the widget has an error and no computed values. Otherwise shows the
   * component, once it is loaded. A component that a load gave and that cannot be created is a
   * failed load. The creation error of a preloaded component is thrown.
   *
   * @param options - `duringChangeDetection` is set by `ngDoCheck`. A failed load then sets its
   *   error in a microtask, after the pass. The other calls create a loaded component only after
   *   the `await` of the load, outside change detection.
   * @returns The component or the fallback that this call created, or `undefined`.
   */
  private render(
    options: { duringChangeDetection?: boolean } = {},
  ): ComponentRef<unknown> | undefined {
    const widget = this.widget();
    const widgetError = this.widgetErrorSource.get(widget.uid);
    if (widgetError?.hasGoodUpdate === false) {
      this.componentRef?.destroy();
      this.componentRef = undefined;
      const isNew = this.fallbackRef === undefined;
      this.fallbackRef ??= this.viewContainerRef.createComponent(WidgetErrorFallbackComponent);
      this.fallbackRef.setInput('error', errorOfWidgetError(widgetError));
      this.fallbackRef.setInput('widget', widget);
      return isNew ? this.fallbackRef : undefined;
    }
    this.fallbackRef?.destroy();
    this.fallbackRef = undefined;
    if (this.componentRef !== undefined || this.component === undefined) {
      return undefined;
    }
    const storeOfLoad = this.storeOfLoad;
    try {
      return this.createComponent(this.component);
    } catch (error) {
      // A component whose creation threw is not created again. The state is cleared here, also
      // when the error of the failed load comes later in a microtask.
      this.component = undefined;
      this.storeOfLoad = undefined;
      if (storeOfLoad === undefined) {
        // A preloaded component is not a failed load, so its creation error is thrown.
        throw error;
      }
      if (options.duringChangeDetection === true) {
        this.handleFailedLoadAfterChangeDetection(storeOfLoad, widget.type);
      } else {
        this.handleFailedLoad(storeOfLoad, widget.type);
      }
      return undefined;
    }
  }

  // A form health that changes during a change detection pass changes bindings of the host that
  // the pass already checked (NG0100 in development mode). So this failed load sets its error in a
  // microtask, as a load that fails sets it after its `await`.
  private handleFailedLoadAfterChangeDetection(store: FormStore, type: string): void {
    const run = this.loadRun;
    queueMicrotask(() => {
      // The form no longer shows a destroyed or replaced widget, so its failure is not a form
      // error.
      if (this.destroyed || run !== this.loadRun) {
        return;
      }
      this.handleFailedLoad(store, type);
    });
  }

  // The load failed, or the component that it gave cannot be created. Sets the error of a failed
  // load on the store of the load, and loads the type again when the form health changes to ok.
  private handleFailedLoad(store: FormStore, type: string): void {
    // The class is not created again.
    this.component = undefined;
    this.storeOfLoad = undefined;
    const code = errorCodes.widgetCouldNotBeLoaded;
    store.dispatch({
      type: 'SET_FORM_HEALTH',
      payload: {
        formHealth: {
          status: 'errored',
          message: `[${code}] Widget "${type}" could not be loaded`,
          code,
        },
      },
    });
    this.loadAgainWhenHealthIsOk(store);
  }

  private followWidgetError(uid: string): void {
    if (uid === this.followedUid) {
      return;
    }
    this.stopFollowingWidgetError();
    this.followedUid = uid;
    this.stopFollowingWidgetError = this.widgetErrorSource.subscribe(uid, () => {
      this.widgetErrorChanged = true;
      this.changeDetectorRef.markForCheck();
    });
  }

  // Loads the type again one time when the form health changes to ok, for example after the host
  // calls `setHealth({ status: 'ok' })`. A load that fails again sets the error again. The first
  // value of the selector is the health of now, which the failed load or the host just set, so a
  // host that sets ok in its `formHealth` listener does not start a load at once.
  private loadAgainWhenHealthIsOk(store: FormStore): void {
    this.healthAfterFailedLoad = formHealth(store.state$)
      .pipe(
        skip(1),
        filter((health) => health.status === 'ok'),
        take(1),
      )
      .subscribe(() => {
        this.healthAfterFailedLoad = undefined;
        this.loadAgain = true;
        this.changeDetectorRef.markForCheck();
      });
  }

  private createComponent(component: Type<WithWidget>): ComponentRef<WithWidget> {
    const componentRef = this.viewContainerRef.createComponent(component);
    this.componentRef = componentRef;
    // The latest widget: a widget with the same identity can arrive while the component loads.
    componentRef.instance.widget = this.widget();
    // Scoped to the form like every id inside the widget.
    (componentRef.location.nativeElement as HTMLElement).id =
      `host-${toDomId(this.formContext.formName, componentRef.instance.widget.uid)}`;
    return componentRef;
  }

  // Gives the new widget object to the component and to the adapter that it provides, so its
  // events use the new event names. The component is checked again at the next change detection.
  private handOver(componentRef: ComponentRef<WithWidget>, widget: FormWidget<string>): void {
    componentRef.instance.widget = widget;
    for (const adapterType of adapterTypes) {
      const adapter = componentRef.injector.get(adapterType, null, { self: true, optional: true });
      if (adapter) {
        adapter.widgetChanged(widget);
        break;
      }
    }
    componentRef.changeDetectorRef.markForCheck();
  }
}
