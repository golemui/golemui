import { isPlatformServer } from '@angular/common';
import {
  type ComponentRef,
  Directive,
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
import { type FormWidget, type WithWidget, errorCodes } from '@golemui/core';
import { toDomId } from '@golemui/core/internals';
import { ActionWidgetAdapter } from '../adapters/action-widget-adapter.service';
import { type BaseWidgetAdapter } from '../adapters/base-widget.adapter';
import { DisplayWidgetAdapter } from '../adapters/display-widget-adapter.service';
import { InputWidgetAdapter } from '../adapters/input-widget-adapter.service';
import { LayoutWidgetAdapter } from '../adapters/layout-widget-adapter.service';
import { AngularFormContext } from '../context/form.context';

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
 */
@Directive({
  selector: '[guiWidget]',
  standalone: true,
})
export class WidgetDirective implements OnChanges, OnInit, OnDestroy {
  widget = input.required<FormWidget<string>>();

  private formContext: AngularFormContext<Type<WithWidget>> = inject(AngularFormContext);
  private platformId = inject(PLATFORM_ID);
  private viewContainerRef = inject(ViewContainerRef);
  private componentRef: ComponentRef<WithWidget> | undefined;
  // The identity of the widget whose component the directive shows or loads.
  private identity: string | undefined;
  // Counts the loads, so a load that a newer widget replaced creates nothing.
  private loadRun = 0;
  private destroyed = false;

  ngOnChanges(changes: SimpleChanges): void {
    const change = changes['widget'];
    if (change && !change.firstChange) {
      this.widgetChanged(this.widget());
    }
  }

  ngOnInit(): void {
    void this.show(this.widget());
  }

  ngOnDestroy() {
    this.destroyed = true;
  }

  private widgetChanged(widget: FormWidget<string>): void {
    if (widgetIdentity(widget) !== this.identity) {
      this.componentRef?.destroy();
      this.componentRef = undefined;
      this.viewContainerRef.clear();
      void this.show(widget);
      return;
    }
    // A component that still loads takes the latest widget when it is created.
    if (this.componentRef) {
      this.handOver(this.componentRef, widget);
    }
  }

  private async show(widget: FormWidget<string>): Promise<void> {
    this.identity = widgetIdentity(widget);
    const run = ++this.loadRun;
    // When the component is already preloaded, create it synchronously so it renders in
    // the same change detection pass. Server renders and hydration both depend on this.
    const preloaded = this.formContext.widgetRegistry.getIfLoaded(widget.type);
    if (preloaded) {
      this.createComponent(preloaded);
      return;
    }
    if (isPlatformServer(this.platformId)) {
      console.warn(
        `[GolemUI] Widget "${widget.type}" was not preloaded; its server markup will be empty. ` +
          'Call preloadFormWidgets() before rendering.',
      );
    }
    // A new config replaces the store of the same context during the load, and a failure of
    // this widget must not mark the newer form as errored.
    const store = this.formContext.store;
    let componentRef: ComponentRef<WithWidget>;
    try {
      const component = await this.formContext.widgetRegistry.loadWidget(widget.type);
      // The directive can be destroyed, or get another widget, while the loader is still running.
      if (this.destroyed || run !== this.loadRun) {
        return;
      }
      componentRef = this.createComponent(component);
    } catch {
      // The form no longer shows a destroyed or replaced widget, so its failure is not a form
      // error.
      if (this.destroyed || run !== this.loadRun) {
        return;
      }
      const code = errorCodes.widgetCouldNotBeLoaded;
      store.dispatch({
        type: 'SET_FORM_HEALTH',
        payload: {
          formHealth: {
            status: 'errored',
            message: `[${code}] Widget "${widget.type}" could not be loaded`,
            code,
          },
        },
      });
      return;
    }
    // Created outside change detection, the component's elements are already in the DOM with no
    // bindings, and a custom element would render once without its properties before the next
    // pass. Bind them before its first update. A template that throws still throws in this pass.
    componentRef.changeDetectorRef.detectChanges();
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
