import { CommonModule, isPlatformServer } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  ElementRef,
  inject,
  input,
  type OnDestroy,
  type OnInit,
  output,
  PLATFORM_ID,
  signal,
  type Type,
} from '@angular/core';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import {
  type Action,
  type FormEvent,
  type FormHealth,
  formHealth,
  type FormInitConfig,
  type FormSubmitEvent,
  type FormWidget,
  getDirectionFromLanguage,
  type ValidatorFn,
  type WidgetErrors,
  widgetErrors as widgetErrorsOfStore,
  type WithWidget,
} from '@golemui/core';
import {
  cloneObject,
  createWidgetErrorLogger,
  hasSubmitAction,
  shortUUID,
  warnOfInnerFormSubmit,
} from '@golemui/core/internals';
import { Observable, share, type Subscription, switchMap, tap } from 'rxjs';
import { AngularFormContext } from '../../context/form.context';
import { WidgetDirective } from '../../directives/widget.directive';
import { type WidgetErrorFallback } from '../widget-error-fallback/widget-error-fallback.component';
import { DefaultFormHealthBoundaryComponent } from './default-form-health-boundary.component';

/** A call of the form API that waits for the start of the form, kept as the action it dispatches. */
type KeptFormCall = Extract<
  Action,
  { type: 'SET_DATA' | 'SET_META' | 'SET_FORM_HEALTH' | 'REPLACE_DEFINITION' }
>;

@Component({
  selector: 'gui-core-form',
  standalone: true,
  templateUrl: './form.component.html',
  imports: [CommonModule, WidgetDirective],
  providers: [AngularFormContext],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    class: 'gui-form',
  },
})
export class FormCoreComponent implements OnInit, OnDestroy {
  // INPUTS
  config = input.required<FormInitConfig<Type<WithWidget>>>();
  validators = input.required<ValidatorFn<any>>();
  autocomplete = input<string | undefined>(undefined);
  /**
   * Wraps the form and renders the error UI for an errored {@link FormHealth}.
   * Defaults to {@link DefaultFormHealthBoundaryComponent} (a red banner).
   */
  formHealthBoundary = input<Type<unknown> | undefined>(undefined);
  protected effectiveHealthBoundary = computed(
    () => this.formHealthBoundary() ?? DefaultFormHealthBoundaryComponent,
  );
  /**
   * The component that the form shows in the place of a widget with an error and no computed
   * values. The form sets its inputs `error` and `widget`. Defaults to a red box with the type,
   * the uid and the message.
   */
  widgetErrorFallback = input<WidgetErrorFallback | undefined>(undefined);
  /**
   * Renders a `div` with the `id` and the `dir` of the form in the place of the `<form>` when the
   * definition has no action with `actionType: 'submit'`. Without it, every definition gets a
   * `<form>`.
   *
   * @internal
   */
  formOnlyWithSubmit = input(false);
  protected direction = signal<'ltr' | 'rtl'>('ltr');
  protected health = signal<FormHealth>({ status: 'ok' });

  // OUTPUTS
  protected formHealth = output<FormHealth>();
  protected formEvent = output<FormEvent>();
  protected formSubmit = output<FormSubmitEvent>();
  /**
   * The errors of the single widgets: the report of the started form first, also when it is
   * empty, then each new report. Not sent during a server render.
   */
  protected widgetErrors = output<WidgetErrors>();

  // INJECTS
  protected context: AngularFormContext<Type<WithWidget>> = inject(AngularFormContext);

  // PRIVATE
  private destroyRef = inject(DestroyRef);
  private platformId = inject(PLATFORM_ID);
  private unsubscribeI18n: () => void = () => undefined;
  protected readonly _defaultFormName = shortUUID();
  // Keys the widget tree in the template. Every initialization bumps it, so the whole tree
  // is destroyed and recreated and every widget subscribes to the store INITIALIZE ran on.
  protected storeGeneration = signal(0);
  // False until the first start has dispatched the calls that waited for it. They wait for the
  // store and for its health subscription, so the host gets the health of the started form first.
  // Not a signal: `setData` reads it, and an effect that calls `setData` must not depend on it.
  private started = false;
  // True from the first INITIALIZE: the store has the start data while the kept calls wait for
  // the health subscription.
  private storeStarted = false;
  // The calls before the first start, in call order.
  private callsBeforeStart: KeptFormCall[] = [];
  // The root layout that `definitionHasSubmit` was computed for. The template asks at each change
  // detection, and the root layout changes only with a new definition.
  private checkedRoot: FormWidget<string> | undefined;
  private definitionHasSubmit = false;

  // One signal reads both inputs, so a change of both in the same change detection pass starts
  // the form one time. With one observable for each input, it starts once for each changed input.
  private startInputs = computed(() => ({ config: this.config(), validators: this.validators() }));

  // `tap()` runs synchronously before `switchMap` accesses the new store, ensuring
  // that `context.initialize()` always fires before we resubscribe to `formHealth`
  private config$ = toObservable(this.startInputs).pipe(
    tap(({ config: c, validators }) => {
      this.unsubscribeI18n();
      this.context.initialize(
        c.widgetLoaders,
        c.middlewares ?? [],
        validators,
        c.validateOn ?? 'eager',
        c.itemRenderers ?? {},
        c.localization,
        c.dependencies ?? {},
        c.functions ?? {},
        c.expressionPolicy ?? 'warn',
        c.metaScopeRoots,
      );
      this.storeGeneration.update((generation) => generation + 1);
      this.context.store.dispatch({
        type: 'INITIALIZE',
        payload: {
          formName: c.formName ?? this._defaultFormName,
          formDef: c.formDef,
        },
      });
      this.storeStarted = true;
      // The setData and setMeta calls at the head of the kept calls give the start data and meta.
      let data = c.data ?? {};
      let meta = c.meta ?? {};
      let leading = 0;
      for (const call of this.callsBeforeStart) {
        if (call.type === 'SET_DATA') {
          data = call.payload.data;
        } else if (call.type === 'SET_META') {
          meta = call.payload.meta;
        } else {
          break;
        }
        leading++;
      }
      this.callsBeforeStart.splice(0, leading);
      this.context.store.dispatch({ type: 'SET_DATA', payload: { data } });
      this.context.store.dispatch({ type: 'SET_META', payload: { meta } });
      this.direction.set(getDirectionFromLanguage(this.context.localization.lang));
      this.unsubscribeI18n = this.context.localization.subscribe((lang) => {
        this.direction.set(getDirectionFromLanguage(lang));
        this.context.store.dispatch({
          type: 'SET_LANGUAGE',
          payload: { lang },
        });
      });
    }),
    share(),
  );

  constructor() {
    // The fallback of each widget reads the input through the context.
    this.context.widgetErrorFallback = this.widgetErrorFallback;
    // A template event binding has no capture phase, so the host listens.
    const host: HTMLElement = inject(ElementRef).nativeElement;
    host.addEventListener('submit', this.onInnerFormSubmit, { capture: true });
    this.destroyRef.onDestroy(() =>
      host.removeEventListener('submit', this.onInnerFormSubmit, { capture: true }),
    );
  }

  // The browser stops the submit of a `<form>` inside the form at the form, so `onFormSubmit` never
  // gets it. Only a capture listener sees it. HTML does not allow a form inside a form. The form is
  // a child of the host.
  private readonly onInnerFormSubmit = (event: Event) => {
    const ownForm = (event.currentTarget as HTMLElement).querySelector(':scope > form');
    const target = event.target as Node | null;
    if (ownForm && target !== ownForm && ownForm.contains(target)) {
      warnOfInnerFormSubmit(this.config().formName ?? this._defaultFormName, target);
    }
  };

  ngOnInit(): void {
    // Resubscribe to the new store `formHealth` whenever config changes
    this.config$
      .pipe(
        switchMap(() => this.healthOfStartedForm()),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((health) => {
        this.health.set(health);
        if (health.status === 'errored') {
          console.error('GolemUI form failed to initialize:', health.message);
        }
        this.formHealth.emit(health);
      });

    this.configureLongLivedEvents();
  }

  // The store sends its current health on subscribe. So the first value is the health of the
  // started form (ok or the error of the start), and the calls that waited for the start follow.
  private healthOfStartedForm(): Observable<FormHealth> {
    return new Observable<FormHealth>((subscriber) => {
      const subscription = formHealth(this.context.store.state$).subscribe(subscriber);
      // Before the kept calls, so that the first report is the report of the started form.
      subscription.add(this.sendWidgetErrors());
      this.dispatchCallsBeforeStart();
      return subscription;
    });
  }

  // Sends each report of the errors of the widgets to the host and writes it to the console. One
  // logger for each start of the form. Nothing during a server render.
  private sendWidgetErrors(): Subscription | undefined {
    if (isPlatformServer(this.platformId)) {
      return undefined;
    }
    const logWidgetErrors = createWidgetErrorLogger();
    return widgetErrorsOfStore(this.context.store.state$).subscribe((report) => {
      logWidgetErrors(report);
      this.widgetErrors.emit(report);
    });
  }

  // Dispatches the kept calls in call order. The form counts as not started during the loop, so
  // a call that a host listener makes during it joins the end of the list.
  private dispatchCallsBeforeStart(): void {
    try {
      let call = this.callsBeforeStart.shift();
      while (call) {
        this.context.store.dispatch(call);
        call = this.callsBeforeStart.shift();
      }
    } finally {
      // Also after a dispatch that throws, or every later call would wait forever.
      this.callsBeforeStart = [];
      this.started = true;
    }
  }

  private dispatchOrKeep(call: KeptFormCall): void {
    if (this.started) {
      this.context.store.dispatch(call);
    } else {
      this.callsBeforeStart.push(call);
    }
  }

  /**
   * Stable events subscriptions.
   * ( Stable events are those that survive store replacements )
   */
  private configureLongLivedEvents() {
    this.context.events$
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((event) => this.formEvent.emit(event));

    this.context.submit$
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((event) => this.formSubmit.emit(event));
  }

  ngOnDestroy(): void {
    this.unsubscribeI18n();
  }

  /**
   * Returns a copy of the form data, as a form event would carry it now: without the values of
   * hidden inputs. Before the form has started, it returns the data the form will start with.
   */
  getData(): Record<string, any> {
    if (this.started) {
      return this.context.getData();
    }
    // Before the start: the data of the last kept setData call, else the data the form starts
    // with.
    for (let index = this.callsBeforeStart.length - 1; index >= 0; index--) {
      const call = this.callsBeforeStart[index];
      if (call.type === 'SET_DATA') {
        return cloneObject(call.payload.data);
      }
    }
    return this.storeStarted ? this.context.getData() : cloneObject(this.config().data ?? {});
  }

  setData(data: Record<string, any>): void {
    this.dispatchOrKeep({ type: 'SET_DATA', payload: { data } });
  }

  setMeta(meta: Record<string, any>): void {
    this.dispatchOrKeep({ type: 'SET_META', payload: { meta } });
  }

  /**
   * Sets the form health. An errored health with a code outside the core's own derive errors
   * shows the boundary, freezes the form and stops its submit event until `{ status: 'ok' }`
   * clears it.
   */
  setHealth(health: FormHealth): void {
    this.dispatchOrKeep({ type: 'SET_FORM_HEALTH', payload: { formHealth: health } });
  }

  /** Gives the form a new definition and keeps its data and what the user did. A widget with the same uid, type and path keeps its component. */
  replaceDefinition(formDef: FormInitConfig<Type<WithWidget>>['formDef']): void {
    this.dispatchOrKeep({ type: 'REPLACE_DEFINITION', payload: { formDef } });
  }

  // The definition decides, so the element stays while the user changes the data.
  protected rendersForm(root: FormWidget<string> | undefined): boolean {
    if (!this.formOnlyWithSubmit()) {
      return true;
    }
    if (root !== this.checkedRoot) {
      this.checkedRoot = root;
      this.definitionHasSubmit = root !== undefined && hasSubmitAction(root);
    }
    return this.definitionHasSubmit;
  }

  protected onFormSubmit(event: SubmitEvent) {
    event.preventDefault();
    this.context.emitSubmitEvent();
  }
}
