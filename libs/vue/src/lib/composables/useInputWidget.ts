import {
  type FormWidget,
  type InputWidget,
  type Validator,
  type WidgetExtraProps,
  widgetViewModel$,
} from '@golemui/core';
import { endErrorOfLostText, toDomId } from '@golemui/core/internals';
import { onMounted, onScopeDispose, ref, type Ref } from 'vue';
import { endWithServerRender } from '../end-with-server-render.js';
import { useVueFormContext } from '../provideFormContext.js';
import { useLatestWidget } from './latest-widget.js';
import { applyViewModelToTemplateData, type WithFlattenedProps } from './template-data.js';

/** The result of {@link useInputWidget}. */
export interface UseInputWidgetReturn<
  T,
  ExtraProps extends WidgetExtraProps<'input'>,
  V = Validator,
> {
  uid: Ref<string>;
  /**
   * The form's `formName`. Every DOM id the widget renders starts with it, so two forms on one
   * page never share an id: pass it as `idPrefix` to GolemUI Components.
   */
  formName: string;
  /**
   * The widget uid behind the form's name: the DOM id of the widget's control, which the ids of
   * its other parts extend (`${domId}_label`, `${domId}-list`). Computed once, when the widget sets
   * up.
   */
  domId: string;
  templateData: Ref<
    WithFlattenedProps<Omit<InputWidget<T, string>, 'validator'>, ExtraProps> & {
      /** The data at the widget's path. */
      value?: T;
      /** The errors to show: empty until the input is touched. */
      errors: string[];
      /** Whether the input is touched and may show its errors. */
      touched?: boolean;
      /** The validator of the widget, with the result of each `{{ }}` in it. */
      validator?: V;
      /**
       * Repeater inputs only: one row layout node per row of the array value, uid and path
       * already indexed.
       */
      rows?: FormWidget<string>[];
    }
  >;
  onValueChanged: (newValue: T) => void;
  /**
   * Repeater inputs only: writes the rows after the control removed the row at `index`. The touched
   * state, errors, injected issues and prop overrides of the other rows move with their rows.
   */
  onRowRemoved: (newRows: T, index: number) => void;
  /** Sends the `filter` event with the text that the user typed. */
  onFilter: (filterText: string) => void;
  onBlur: () => void;
  injectValidationIssues: (issues: string[] | null) => void;
}

/**
 * Connects an input widget to its form.
 *
 * @typeParam T - The type of the value of the widget.
 * @typeParam ExtraProps - The props of the widget.
 * @typeParam V - The type of the validator, for a widget that reads a rule other than `required`.
 * @param widget - The widget of the form definition.
 * @returns The data to render and the functions that report what the user does.
 */
export function useInputWidget<
  T,
  ExtraProps extends WidgetExtraProps<'input'> = Record<string, any>,
  V = Validator,
>(widget: InputWidget<T, string>): UseInputWidgetReturn<T, ExtraProps, V> {
  const formContext = useVueFormContext();
  // A new definition can give this widget a new object: events and store paths use the latest.
  const latestWidget = useLatestWidget(widget);
  const uid = ref(widget.uid);
  const templateData = ref({ errors: [] }) as UseInputWidgetReturn<
    T,
    ExtraProps,
    V
  >['templateData'];

  const viewModelSub = formContext.store.state$
    .pipe(widgetViewModel$<T>(widget.uid))
    .subscribe((viewModel) => {
      applyViewModelToTemplateData(templateData, viewModel, formContext.dependencies, (vm) => ({
        value: vm.value,
        // `errors` is shared between widgets while the form is untouched, so never write into it.
        errors: vm.errors,
        touched: vm.touched,
        // Keep the last rows while hidden, the view model empties them.
        ...(vm.widget !== undefined ? { rows: vm.rows } : {}),
      }));
    });
  endWithServerRender(formContext, viewModelSub);

  // The widget and its children can report an error of their own before `onMounted`.
  const issuesAtStart = formContext.store.getState().injectedValidations[widget.path];
  onMounted(() => {
    endErrorOfLostText(formContext.store, latestWidget().path, issuesAtStart);
    formContext.emitEvent('load', latestWidget());
  });

  // Vue keeps DOM listeners bound until the node is removed, so a blur during unmount can fire
  // after this scope was disposed. A late SET_WIDGET_DATA would re-create a removed row's data
  // containers through set() and bring the row back, and a late ATTEMPT_VALIDATION would mark
  // the whole form touched.
  let disposed = false;

  onScopeDispose(() => {
    disposed = true;
    viewModelSub.unsubscribe();
  });

  // The form context can run the call later, so the check for a removed widget is inside.
  const callForm = (call: () => void) =>
    formContext.callFromWidget(() => {
      if (!disposed) {
        call();
      }
    });

  const onValueChanged = (newValue: T) =>
    callForm(() => {
      formContext.store.dispatch({
        type: 'SET_WIDGET_DATA',
        payload: { path: latestWidget().path, data: newValue },
      });
      formContext.emitEvent('change', latestWidget());
    });

  const onRowRemoved = (newRows: T, index: number) =>
    callForm(() => {
      const { path } = latestWidget();
      formContext.store.dispatch({
        type: 'SET_WIDGET_DATA',
        payload: { path, data: newRows, rowChange: { type: 'removed', index } },
      });
      formContext.emitEvent('change', latestWidget());
    });

  const onFilter = (filterText: string) =>
    callForm(() => formContext.emitEvent('filter', latestWidget(), filterText));

  const injectValidationIssues = (issues: string[] | null) =>
    callForm(() =>
      formContext.store.dispatch({
        type: 'INJECT_VALIDATION_ISSUES',
        payload: { path: latestWidget().path, issues, reportedByWidget: true },
      }),
    );

  const onBlur = () =>
    callForm(() => {
      formContext.store.dispatch({
        type: 'ATTEMPT_VALIDATION',
        payload: { reason: 'blur', path: latestWidget().path, uid: widget.uid },
      });
      formContext.emitEvent('blur', latestWidget());
    });

  return {
    uid,
    formName: formContext.formName,
    domId: toDomId(formContext.formName, widget.uid),
    templateData,
    onValueChanged,
    onRowRemoved,
    onFilter,
    onBlur,
    injectValidationIssues,
  };
}
