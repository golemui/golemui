import {
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  Directive,
  inject,
  input,
  signal,
  type Type,
} from '@angular/core';
import { type ComponentFixture, TestBed } from '@angular/core/testing';
import {
  type FormHealth,
  type FormWidget,
  type LayoutWidget,
  preloadFormWidgets,
  type State,
  type WithWidget,
} from '@golemui/core';
import { Observable } from 'rxjs';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { AngularFormContext } from './context/form.context';
import { WidgetDirective } from './directives/widget.directive';
import { noopValidators, stubWidgetLoaders } from './ssr.fixture';

/**
 * The widget directive inside a form context that a host provides, without a form component.
 * `AngularFormContext` and `WidgetDirective` are public, so a widget set can render a widget this
 * way. Each test controls the store and the change detection passes.
 *
 * Run: npx vitest run --config libs/angular/vite.config.mts src/lib/widget-error-directive.spec.ts
 */

type StubContext = AngularFormContext<Type<WithWidget>>;
type StubLoaders = Record<string, () => Promise<Type<WithWidget>>>;

/** Fails while `price` is not a number. */
const TOTAL_TEXT = 'Total: {{ $form.price.toFixed(2) }}';

const totalAlert = { uid: 'total', kind: 'display', type: 'alert', props: { text: TOTAL_TEXT } };

const firstNameInput = { uid: 'firstName', kind: 'input', type: 'textinput', path: 'firstName' };

const couldNotBeLoaded: FormHealth = {
  status: 'errored',
  code: 30,
  message: '[30] Widget "flaky" could not be loaded',
};

/** The number of evaluations of the template of `CountingWidgetErrorComponent`. */
let customFallbackEvaluations = 0;

/** A custom fallback that counts the evaluations of its template. */
@Component({
  standalone: true,
  selector: 'gui-counting-widget-error',
  template: `<p class="custom-widget-error" [id]="recordEvaluation()">{{ widget().uid }}</p>`,
})
class CountingWidgetErrorComponent {
  error = input.required<Error>();
  widget = input.required<FormWidget<string>>();

  protected recordEvaluation(): string {
    customFallbackEvaluations++;
    return `custom-${this.widget().uid}`;
  }
}

/** Renders the widget of the `widget` signal inside the form context that it provides. */
@Directive()
abstract class WidgetHost {
  context: StubContext = inject(AngularFormContext);
  changeDetectorRef = inject(ChangeDetectorRef);
  widget = signal<FormWidget<string>>({} as FormWidget<string>);
}

@Component({
  standalone: true,
  imports: [WidgetDirective],
  providers: [AngularFormContext],
  template: `<ng-container guiWidget [widget]="widget()" />`,
})
class WidgetHostComponent extends WidgetHost {}

/** Checks its view only after a `markForCheck` or a new `widget`. */
@Component({
  standalone: true,
  imports: [WidgetDirective],
  providers: [AngularFormContext],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<ng-container guiWidget [widget]="widget()" />`,
})
class OnPushWidgetHostComponent extends WidgetHost {}

/**
 * A loader of the stub text input that fails for the first `failures` calls. A new loader for each
 * test, because the widget registry keeps a load by its loader.
 */
const loaderThatFails = (failures: number) => {
  const loader = {
    calls: 0,
    load: async (): Promise<Type<WithWidget>> => {
      loader.calls++;
      if (loader.calls <= failures) {
        throw new Error('The import failed');
      }
      return stubWidgetLoaders.textinput();
    },
  };
  return loader;
};

/**
 * Counts the open subscriptions of `state$` of the store, from this call on. The widget directive
 * and the error source read `state$` when they subscribe.
 */
const countStoreSubscriptions = (context: StubContext) => {
  const counter = { open: 0 };
  const states = context.store.state$;
  context.store.state$ = new Observable<State>((subscriber) => {
    counter.open++;
    const subscription = states.subscribe(subscriber);
    return () => {
      counter.open--;
      subscription.unsubscribe();
    };
  });
  return counter;
};

let fixture: ComponentFixture<WidgetHost>;
let isDestroyed = false;

const destroyHost = () => {
  if (!isDestroyed) {
    isDestroyed = true;
    fixture.destroy();
  }
};

/** The widget of the definition with this uid: a child of the root layout. */
const widgetOf = (context: StubContext, uid: string): FormWidget<string> => {
  const root = context.store.getState().formDef.form as LayoutWidget;
  const widget = root.children.find((child) => child.uid === uid);
  if (widget === undefined) {
    throw new Error(`No widget with the uid "${uid}" in the definition`);
  }
  return widget as FormWidget<string>;
};

/**
 * Starts a store with a root layout of these children, and renders the child with the uid `show`.
 */
const mountWidget = (
  host: Type<WidgetHost>,
  options: {
    children: unknown[];
    show: string;
    data?: Record<string, unknown>;
    widgetLoaders?: StubLoaders;
    fallback?: Type<unknown>;
  },
) => {
  isDestroyed = false;
  fixture = TestBed.createComponent(host);
  const { context } = fixture.componentInstance;
  context.initialize(
    { ...stubWidgetLoaders, ...options.widgetLoaders },
    [],
    noopValidators,
    'eager',
    {},
    undefined,
    {},
  );
  if (options.fallback !== undefined) {
    context.widgetErrorFallback = signal(options.fallback);
  }
  const subscriptions = countStoreSubscriptions(context);
  context.store.dispatch({
    type: 'INITIALIZE',
    payload: {
      formName: 'directive',
      formDef: { form: { uid: 'root', kind: 'layout', type: 'flex', children: options.children } },
    },
  });
  // As the form component starts a store: the widgets get their values from the start data.
  context.store.dispatch({ type: 'SET_DATA', payload: { data: options.data ?? {} } });
  fixture.componentInstance.widget.set(widgetOf(context, options.show));
  fixture.detectChanges(false);
  return {
    context,
    subscriptions,
    /** Gives the directive another widget object. */
    showWidget: (widget: FormWidget<string>) => {
      fixture.componentInstance.widget.set(widget);
      fixture.detectChanges(false);
    },
    /** Waits until the store has the code 30 of a failed load. */
    waitForTheFailedLoad: () =>
      vi.waitFor(() => expect(context.store.getState().formHealth).toEqual(couldNotBeLoaded)),
  };
};

const query = (selector: string) =>
  (fixture.nativeElement as HTMLElement).querySelector<HTMLElement>(selector);

const inputValue = (name: string) =>
  (fixture.nativeElement as HTMLElement).querySelector<HTMLInputElement>(`input[name="${name}"]`)
    ?.value;

beforeAll(async () => {
  await preloadFormWidgets({ widgetLoaders: stubWidgetLoaders });
});

beforeEach(() => {
  customFallbackEvaluations = 0;
  // A failed load writes the errored health.
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
});

afterEach(() => {
  destroyHost();
  vi.restoreAllMocks();
});

describe('the widget directive inside a form context without a form component', () => {
  it('shows the default fallback when no form component set a custom fallback', () => {
    mountWidget(WidgetHostComponent, { children: [totalAlert], show: 'total' });

    expect(query('.gui-widget-error')?.textContent).toContain('alert[total]');
  });

  it('shows the component in the place of the fallback in an OnPush parent when the data gives the widget values', () => {
    const { context } = mountWidget(OnPushWidgetHostComponent, {
      children: [totalAlert],
      show: 'total',
    });
    expect(query('.gui-widget-error')).not.toBeNull();

    context.store.dispatch({ type: 'SET_DATA', payload: { data: { price: 2 } } });
    fixture.detectChanges(false);

    expect(query('.gui-widget-error')).toBeNull();
    expect(query('p[id="total"]')?.textContent).toBe('Total: 2.00');
  });

  it('loads a failed type again in an OnPush parent when the form health changes to ok', async () => {
    const loader = loaderThatFails(1);
    const { context, waitForTheFailedLoad } = mountWidget(OnPushWidgetHostComponent, {
      children: [{ uid: 'lastName', kind: 'input', type: 'flaky', path: 'lastName' }],
      show: 'lastName',
      data: { lastName: 'Lovelace' },
      widgetLoaders: { flaky: loader.load },
    });
    await waitForTheFailedLoad();

    context.store.dispatch({
      type: 'SET_FORM_HEALTH',
      payload: { formHealth: { status: 'ok' } },
    });
    fixture.detectChanges(false);

    await vi.waitFor(() => {
      expect(inputValue('lastName')).toBe('Lovelace');
    });
    expect(loader.calls).toBe(2);
  });

  it('ends its subscriptions of the store when it is destroyed', () => {
    const { subscriptions } = mountWidget(WidgetHostComponent, {
      children: [totalAlert],
      show: 'total',
    });
    expect(subscriptions.open).toBeGreaterThan(0);

    destroyHost();

    expect(subscriptions.open).toBe(0);
  });

  it('ends the wait for the form health when it is destroyed after a failed load', async () => {
    const { subscriptions, waitForTheFailedLoad } = mountWidget(WidgetHostComponent, {
      children: [{ uid: 'lastName', kind: 'input', type: 'flaky', path: 'lastName' }],
      show: 'lastName',
      widgetLoaders: { flaky: loaderThatFails(Infinity).load },
    });
    await waitForTheFailedLoad();
    expect(subscriptions.open).toBe(2);

    destroyHost();

    expect(subscriptions.open).toBe(0);
  });

  it('stops following the error of the old widget when it gets a widget with another uid', () => {
    const { context, subscriptions, showWidget } = mountWidget(WidgetHostComponent, {
      children: [totalAlert, firstNameInput],
      show: 'total',
      data: { firstName: 'Ada' },
    });

    showWidget(widgetOf(context, 'firstName'));
    expect(query('.gui-widget-error')).toBeNull();
    expect(inputValue('firstName')).toBe('Ada');
    destroyHost();

    expect(subscriptions.open).toBe(0);
  });

  it('ends the wait for the form health of a failed load when it gets a widget with another type', async () => {
    const loader = loaderThatFails(Infinity);
    const { context, subscriptions, showWidget, waitForTheFailedLoad } = mountWidget(
      WidgetHostComponent,
      {
        children: [{ uid: 'lastName', kind: 'input', type: 'flaky', path: 'lastName' }],
        show: 'lastName',
        data: { lastName: 'Lovelace' },
        widgetLoaders: { flaky: loader.load },
      },
    );
    await waitForTheFailedLoad();

    showWidget({ ...widgetOf(context, 'lastName'), type: 'textinput' } as FormWidget<string>);
    expect(inputValue('lastName')).toBe('Lovelace');
    destroyHost();

    expect(subscriptions.open).toBe(0);
    expect(loader.calls).toBe(1);
  });

  it('evaluates the template of a custom fallback with the same inputs no second time when a pass checks its parent view', () => {
    mountWidget(WidgetHostComponent, {
      children: [totalAlert],
      show: 'total',
      fallback: CountingWidgetErrorComponent,
    });
    const evaluationsAfterMount = customFallbackEvaluations;
    expect(evaluationsAfterMount).toBeGreaterThan(0);

    // As after a click in the host: the next pass checks every view that is not OnPush.
    fixture.componentInstance.changeDetectorRef.markForCheck();
    fixture.detectChanges(false);
    fixture.componentInstance.changeDetectorRef.markForCheck();
    fixture.detectChanges(false);

    expect(customFallbackEvaluations).toBe(evaluationsAfterMount);
  });
});
