import { isPlatformBrowser } from '@angular/common';
import { inject, PLATFORM_ID, type Type, type WritableSignal } from '@angular/core';
import {
  type FormWidget,
  type WidgetViewModel,
  type WithWidget,
  widgetViewModel$,
} from '@golemui/core';
import { assertNoPropCollisions, toDomId } from '@golemui/core/internals';
import { Subject, takeUntil } from 'rxjs';
import { AngularFormContext } from '../context/form.context';

export abstract class BaseWidgetAdapter<F extends FormWidget> {
  protected context = inject(AngularFormContext);
  // Field initializer: `init()` runs outside the injection context.
  protected isBrowser = isPlatformBrowser(inject(PLATFORM_ID));
  protected destroy$ = new Subject<void>();
  protected widget!: F;

  private ids = { formName: '', domId: '' };

  // A new config replaces the store of the same context, or it starts the form again with the same
  // store of the host. The form builds new widgets then, so these two belong to this widget for its
  // whole life.
  private storeOfWidget: AngularFormContext<Type<WithWidget>>['store'] | undefined;
  private startedStoreRun: number | undefined;

  /**
   * The form's `formName`. Every DOM id the widget renders starts with it, so two forms on one
   * page never share an id: pass it as `idPrefix` to GolemUI Components. Set by `init`.
   */
  get formName(): string {
    return this.ids.formName;
  }

  /**
   * The widget uid behind the form's name: the DOM id of the widget's control, which the ids of
   * its other parts extend (`${domId}_label`, `${domId}-list`). Set by `init`, once per widget:
   * the form builds its widgets again when it starts again with a new name.
   */
  get domId(): string {
    return this.ids.domId;
  }

  /** Keeps the widget and computes its ids. Every `init` calls it first. */
  protected setWidget(widget: F) {
    this.widget = widget;
    const formName = this.context.formName;
    this.ids = { formName, domId: toDomId(formName, widget.uid as string) };
    this.storeOfWidget = this.context.store;
    this.startedStoreRun = this.context.startedStoreRuns;
  }

  /**
   * Takes the widget object of a new definition for the same widget: same uid, type and path. The
   * events and the store paths of the adapter use it. `WidgetDirective` calls it for the adapter
   * that the component of the widget provides.
   *
   * @param widget - The widget of the new definition.
   */
  widgetChanged(widget: F): void {
    this.widget = widget;
  }

  /**
   * False after the form started again, with a new store or with the same store of the host. A
   * removed widget of the old form can still call its adapter, for example with the blur of a
   * removed input that had the focus. Such a call must not change the new form or send an event to
   * the app.
   *
   * @returns False only when the form started again after this widget. An adapter whose `init` does
   * not call `setWidget` has no kept store, so it returns true.
   */
  protected belongsToCurrentForm(): boolean {
    if (this.storeOfWidget === undefined) {
      return true;
    }
    return (
      this.context.store === this.storeOfWidget &&
      this.context.startedStoreRuns === this.startedStoreRun
    );
  }

  /**
   * Feeds the templateData signal from the widget's view model: the calculated widget and its
   * props in one flattened object, plus the extra fields the concrete adapter reads from the view
   * model. Each value is built from the view model alone, so a prop that a new definition removes
   * is gone.
   *
   * While the widget is hidden the view model carries no calculated widget, so that part is
   * skipped and the last visible values stay in place until the parent removes the component.
   * A widget with an error and no computed values carries none either.
   */
  protected templateDataUpdater<TemplateData extends Record<string, any>>(
    templateData: WritableSignal<TemplateData>,
    extraFields?: (viewModel: WidgetViewModel) => Record<string, unknown>,
  ) {
    this.context.store.state$
      .pipe(takeUntil(this.destroy$), widgetViewModel$(this.widget.uid))
      .subscribe((viewModel) => {
        templateData.update((current) => {
          let next: Record<string, any>;
          const calculatedWidget = viewModel.widget;
          if (calculatedWidget === undefined) {
            next = { ...current };
          } else {
            const obj = {
              ...calculatedWidget,
              lang: viewModel.lang,
              deps: this.context.dependencies,
            };
            assertNoPropCollisions(
              calculatedWidget.uid,
              calculatedWidget.props,
              obj,
              calculatedWidget.kind,
            );
            next = { ...obj, ...calculatedWidget.props };
          }
          if (extraFields) {
            Object.assign(next, extraFields(viewModel));
          }
          return next as TemplateData;
        });
      });
  }

  destroy() {
    this.destroy$.next();
  }
}
