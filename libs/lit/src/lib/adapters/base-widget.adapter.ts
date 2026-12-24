import {
  type FormWidget,
  type WidgetViewModel,
  type WithWidget,
  widgetViewModel$,
} from '@golemui/core';
import { assertNoPropCollisions, toDomId } from '@golemui/core/internals';
import { Subject, takeUntil } from 'rxjs';
import { type LitFormContext } from '../context/form.context.js';

export abstract class BaseWidgetAdapter<F extends FormWidget> {
  context!: LitFormContext<WithWidget>;
  templateData: any = {};
  protected destroy$ = new Subject<void>();
  protected widget!: F;

  templateDataChanged$ = new Subject<void>();

  private ids = { formName: '', domId: '' };

  // A new config replaces the store of the same context, or it starts the form again with the same
  // store of the host. The form builds new widgets then, so these two belong to this widget for its
  // whole life.
  private storeOfWidget: LitFormContext<WithWidget>['store'] | undefined;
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

  /**
   * Takes the widget object that the parent gives now. A new definition can give a widget that
   * keeps its uid, its type and its path a new object, for example with another event name, and
   * the calls of the adapter then act on the widget of the current definition. `gui-widget` calls
   * it for the adapter in the field `adapter` of the element of the widget, after it set the
   * `widget` of that element.
   *
   * @param widget - The widget, with the uid, the type and the path of the widget of `init`.
   */
  widgetChanged(widget: F) {
    this.widget = widget;
  }

  /** Keeps the widget and computes its ids. Every `init` calls it first. */
  protected setWidget(widget: F) {
    this.widget = widget;
    // An element sets the context before `init`; without one the ids take no prefix.
    const formName = this.context?.formName ?? '';
    this.ids = { formName, domId: toDomId(formName, widget.uid as string) };
    this.storeOfWidget = this.context?.store;
    this.startedStoreRun = this.context?.startedStoreRuns;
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
      this.context?.store === this.storeOfWidget &&
      this.context?.startedStoreRuns === this.startedStoreRun
    );
  }

  private loadEmittedForUid: string | undefined;

  /**
   * True the first time only. A DOM move disconnects and reconnects the element, which re-runs
   * `init`, and the subscription must be recreated there but `load` must not fire again.
   */
  protected shouldEmitLoad(): boolean {
    if (this.loadEmittedForUid === this.widget.uid) {
      return false;
    }
    this.loadEmittedForUid = this.widget.uid as string;
    return true;
  }

  protected setTemplateData(patch: any) {
    this.templateData = { ...this.templateData, ...patch };
    this.templateDataChanged$.next();
  }

  /**
   * Builds templateData from each view model emission: the calculated widget and its props
   * flattened into one object, plus the extra fields the concrete adapter reads from the view
   * model.
   *
   * The templateData of a visible widget has no key of the emission before. So a key that the
   * calculated widget and its props do not have any more is not in the templateData, for example
   * a prop that a new definition removes. A hidden widget's view model has no calculated widget,
   * so the last visible values stay until the parent removes the element. A widget with an error
   * and no computed values has no calculated widget either, and `gui-widget` shows the fallback
   * in its place. The extra fields are always applied.
   */
  protected templateDataUpdater(
    extraFields?: (viewModel: WidgetViewModel) => Record<string, unknown>,
  ) {
    this.context.store.state$
      .pipe(takeUntil(this.destroy$), widgetViewModel$(this.widget.uid))
      .subscribe((viewModel) => {
        const calculatedWidget = viewModel.widget;
        let next: Record<string, any>;
        if (calculatedWidget === undefined) {
          next = { ...this.templateData };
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
        this.templateData = next;
        this.templateDataChanged$.next();
      });
  }

  destroy() {
    this.destroy$.next();
  }
}
