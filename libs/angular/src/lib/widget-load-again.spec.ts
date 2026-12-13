import {
  Component,
  inject,
  Injectable,
  isDevMode,
  signal,
  type Type,
  viewChild,
} from '@angular/core';
import { type ComponentFixture, TestBed } from '@angular/core/testing';
import {
  type FormHealth,
  type FormInitConfig,
  type FormWidget,
  preloadFormWidgets,
  type WithWidget,
} from '@golemui/core';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { FormCoreComponent } from './components/form/form.component';
import { WidgetDirective } from './directives/widget.directive';
import { noopValidators, stubWidgetLoaders } from './ssr.fixture';

type StubConfig = FormInitConfig<Type<WithWidget>>;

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

const configWith = (load: () => Promise<Type<WithWidget>>): StubConfig => ({
  formDef: {
    form: {
      uid: 'root',
      kind: 'layout',
      type: 'flex',
      children: [{ uid: 'lastName', kind: 'input', type: 'flaky', path: 'lastName' }],
    },
  },
  widgetLoaders: { ...stubWidgetLoaders, flaky: load },
  data: { lastName: 'Lovelace' },
});

/** A service that no injector of these tests provides. */
@Injectable()
class ServiceWithoutProvider {}

/** The number of times that the creation of `NeedsServiceComponent` started. */
let creationAttempts = 0;

/** A widget component that cannot be created: it injects a service that no injector provides. */
@Component({ standalone: true, selector: 'gui-needs-service', template: `<p>never</p>` })
class NeedsServiceComponent implements WithWidget {
  widget!: WithWidget['widget'];

  constructor() {
    creationAttempts++;
    inject(ServiceWithoutProvider);
  }
}

/** Fails while `price` is not a number. */
const TOTAL_TEXT = 'Total: {{ $form.price.toFixed(2) }}';

/** A widget of this type that reads `price` in its text. */
const totalWidget = (type: string) => ({
  uid: 'total',
  kind: 'display',
  type,
  props: { text: TOTAL_TEXT },
});

const rootLayout = (children: unknown[]) => ({
  form: { uid: 'root', kind: 'layout', type: 'flex', children },
});

/**
 * A form without data whose only widget reads `price` in its text, so the widget has an error and
 * no computed values until the data has a price. `load` loads the type of the widget.
 */
const totalConfigWith = (load: () => Promise<Type<WithWidget>>): StubConfig => ({
  formDef: rootLayout([totalWidget('needsService')]),
  widgetLoaders: { ...stubWidgetLoaders, needsService: load },
  data: {},
});

@Component({
  standalone: true,
  imports: [FormCoreComponent],
  template: `<gui-core-form
    [config]="config()"
    [validators]="validators"
    (formHealth)="healths.push($event)"
  />`,
})
class FormHostComponent {
  config = signal<StubConfig>(configWith(loaderThatFails(0).load));
  validators = noopValidators;
  healths: FormHealth[] = [];
  form = viewChild.required(FormCoreComponent);
}

/**
 * Writes each form health into a plain field that its template shows. A field that changes during
 * a change detection pass, after the pass checked the template, gives NG0100 in development mode.
 */
@Component({
  standalone: true,
  imports: [FormCoreComponent],
  template: `<gui-core-form
      [config]="config()"
      [validators]="validators"
      (formHealth)="lastHealth = $event"
    />
    <p class="last-health">{{ lastHealth?.status }}</p>`,
})
class PlainFieldHostComponent extends FormHostComponent {
  lastHealth: FormHealth | undefined;
}

const couldNotBeLoaded: FormHealth = {
  status: 'errored',
  code: 30,
  message: '[30] Widget "flaky" could not be loaded',
};

const needsServiceCouldNotBeLoaded: FormHealth = {
  status: 'errored',
  code: 30,
  message: '[30] Widget "needsService" could not be loaded',
};

let fixture: ComponentFixture<FormHostComponent>;

const lastNameInput = () =>
  (fixture.nativeElement as HTMLElement).querySelector<HTMLInputElement>('input[name="lastName"]');

const fallbackElement = () =>
  (fixture.nativeElement as HTMLElement).querySelector('gui-widget-error-fallback');

const lastHealthText = () =>
  (fixture.nativeElement as HTMLElement).querySelector('.last-health')?.textContent?.trim();

/** The paragraph of the stub text widget with the uid `total`. */
const totalParagraph = () =>
  (fixture.nativeElement as HTMLElement).querySelector<HTMLElement>('p[id="total"]');

/** The `console.error` calls with an NG0100 error. */
const expressionChangedErrors = () =>
  vi
    .mocked(console.error)
    .mock.calls.filter((args) => args.some((arg) => String(arg).includes('NG0100')));

/** Waits until the pending microtasks ran, for example the end of a load. */
const afterMicrotasks = () => new Promise((resolve) => setTimeout(resolve, 0));

/**
 * Records the errors of the `show` calls of the widget directive. The directive does not wait for
 * `show`, so an error of it is an unhandled rejection, which an app reports to its `ErrorHandler`.
 * A test runner reports it as an error of the run, so this spy handles each promise at once.
 */
const recordShowErrors = () => {
  const errors: unknown[] = [];
  const directive = WidgetDirective.prototype as unknown as {
    show: (widget: FormWidget<string>) => Promise<void>;
  };
  const show = directive.show;
  vi.spyOn(directive, 'show').mockImplementation(function (
    this: unknown,
    widget: FormWidget<string>,
  ) {
    const shown = show.call(this, widget);
    shown.catch((error: unknown) => {
      errors.push(error);
    });
    return shown;
  });
  return errors;
};

/**
 * Mounts the form of `totalConfigWith` with a type that loads `NeedsServiceComponent`, and waits
 * for the end of the load. The widget shows its fallback, and the component is not created yet.
 */
const mountAfterTheLoad = async () => {
  fixture = TestBed.createComponent(FormHostComponent);
  fixture.componentInstance.config.set(totalConfigWith(async () => NeedsServiceComponent));
  fixture.detectChanges();
  await afterMicrotasks();
  fixture.detectChanges();
  return {
    form: fixture.componentInstance.form(),
    healthCount: fixture.componentInstance.healths.length,
  };
};

/** Mounts the form and waits for the failed load of the widget. */
const mountAndWaitForTheFailure = async (load: () => Promise<Type<WithWidget>>) => {
  fixture = TestBed.createComponent(FormHostComponent);
  fixture.componentInstance.config.set(configWith(load));
  fixture.detectChanges();
  await vi.waitFor(() => {
    fixture.detectChanges();
    expect(fixture.componentInstance.healths.at(-1)).toEqual(couldNotBeLoaded);
  });
};

const setHealthOk = () => {
  fixture.componentInstance.form().setHealth({ status: 'ok' });
  fixture.detectChanges();
};

/** Runs a change detection pass and the timers five times, so a load that starts at once has run. */
const runChecksAndTimers = async () => {
  for (let round = 0; round < 5; round++) {
    fixture.detectChanges();
    await new Promise((resolve) => setTimeout(resolve, 0));
  }
};

beforeAll(async () => {
  // Only the layout is preloaded. The widget of the test loads on demand.
  await preloadFormWidgets({ widgetLoaders: stubWidgetLoaders });
});

beforeEach(() => {
  // The errored health is logged, which is expected here.
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
});

afterEach(() => {
  fixture.destroy();
  vi.restoreAllMocks();
});

describe('a widget whose load failed', () => {
  it('loads its type again when the form health changes to ok, and shows the widget', async () => {
    const loader = loaderThatFails(1);
    await mountAndWaitForTheFailure(loader.load);
    expect(lastNameInput()).toBeNull();

    setHealthOk();

    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(lastNameInput()?.value).toBe('Lovelace');
    });
    expect(loader.calls).toBe(2);
    expect(fixture.componentInstance.healths.at(-1)).toEqual({ status: 'ok' });
  });

  it('sets the error of the form health again when the second load fails, and loads no third time', async () => {
    const loader = loaderThatFails(2);
    await mountAndWaitForTheFailure(loader.load);
    const healthCount = fixture.componentInstance.healths.length;

    setHealthOk();

    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(fixture.componentInstance.healths.slice(healthCount)).toEqual([
        { status: 'ok' },
        couldNotBeLoaded,
      ]);
    });
    // More change detection passes start no other load.
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(loader.calls).toBe(2);
    expect(lastNameInput()).toBeNull();
  });

  it('loads its type no second time while the form health stays errored', async () => {
    const loader = loaderThatFails(1);
    await mountAndWaitForTheFailure(loader.load);

    fixture.componentInstance.form().setData({ lastName: 'Byron' });
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(loader.calls).toBe(1);
    expect(lastNameInput()).toBeNull();
  });

  it('waits for a later change of the health to ok when the formHealth listener of the host sets ok at the failure', async () => {
    const loader = loaderThatFails(Infinity);
    fixture = TestBed.createComponent(FormHostComponent);
    fixture.componentInstance.config.set(configWith(loader.load));
    fixture.detectChanges();
    const form = fixture.componentInstance.form();
    form['formHealth'].subscribe((health) => {
      if (health.status === 'errored' && health.code === 30) {
        form.setHealth({ status: 'ok' });
      }
    });
    await vi.waitFor(() => {
      expect(fixture.componentInstance.healths).toContainEqual(couldNotBeLoaded);
    });

    await runChecksAndTimers();

    expect(loader.calls).toBe(1);

    form.setHealth({ status: 'errored', code: 1001, message: '[1001] Set by the host' });
    form.setHealth({ status: 'ok' });
    await runChecksAndTimers();

    expect(loader.calls).toBe(2);
  });
});

describe('a widget whose component cannot be created', () => {
  beforeEach(() => {
    creationAttempts = 0;
  });

  it('sets the error of a failed load when the data gives the widget values after the load, and loads the type again when the form health changes to ok', async () => {
    fixture = TestBed.createComponent(FormHostComponent);
    fixture.componentInstance.config.set(totalConfigWith(async () => NeedsServiceComponent));
    fixture.detectChanges();
    // The load ends while the fallback shows, so the directive does not create the component yet.
    await afterMicrotasks();
    fixture.detectChanges();
    expect(fallbackElement()).not.toBeNull();
    expect(creationAttempts).toBe(0);
    const form = fixture.componentInstance.form();
    const healthCount = fixture.componentInstance.healths.length;

    form.setData({ price: 2 });
    fixture.detectChanges();
    // The error of the failed load comes in a microtask after the pass.
    await afterMicrotasks();

    expect(creationAttempts).toBe(1);
    expect(form['context'].store.getState().formHealth).toEqual(needsServiceCouldNotBeLoaded);
    expect(fixture.componentInstance.healths.slice(healthCount)).toEqual([
      needsServiceCouldNotBeLoaded,
    ]);
    expect(fallbackElement()).toBeNull();

    setHealthOk();

    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(fixture.componentInstance.healths.slice(healthCount)).toEqual([
        needsServiceCouldNotBeLoaded,
        { status: 'ok' },
        needsServiceCouldNotBeLoaded,
      ]);
    });
    expect(creationAttempts).toBe(2);
  });

  it('throws the error of a preloaded component to Angular one time, and sets no error of a failed load', async () => {
    const preloadedLoader = async (): Promise<Type<WithWidget>> => NeedsServiceComponent;
    await preloadFormWidgets({ widgetLoaders: { needsService: preloadedLoader } });
    fixture = TestBed.createComponent(FormHostComponent);
    fixture.componentInstance.config.set(totalConfigWith(preloadedLoader));
    fixture.detectChanges();
    expect(fallbackElement()).not.toBeNull();
    const form = fixture.componentInstance.form();

    form.setData({ price: 2 });

    expect(() => fixture.detectChanges()).toThrow(/ServiceWithoutProvider/);
    expect(creationAttempts).toBe(1);
    expect(form['context'].store.getState().formHealth).toEqual({ status: 'ok' });
    expect(fixture.componentInstance.healths).toEqual([{ status: 'ok' }]);

    // A new error of the widget does not start a second creation.
    form.setData({ price: 'abc' });
    fixture.detectChanges();

    expect(creationAttempts).toBe(1);
  });

  it('sends the error of the failed load after the change detection pass, so a host that shows the health from a plain field gets no NG0100', async () => {
    // Angular checks for NG0100 only in development mode.
    expect(isDevMode()).toBe(true);
    const host = TestBed.createComponent(PlainFieldHostComponent);
    fixture = host;
    host.componentInstance.config.set(totalConfigWith(async () => NeedsServiceComponent));
    host.detectChanges();
    await afterMicrotasks();
    host.detectChanges();
    expect(fallbackElement()).not.toBeNull();
    expect(lastHealthText()).toBe('ok');

    host.componentInstance.form().setData({ price: 2 });
    host.detectChanges();
    await afterMicrotasks();
    host.detectChanges();

    expect(creationAttempts).toBe(1);
    expect(host.componentInstance.lastHealth).toEqual(needsServiceCouldNotBeLoaded);
    expect(lastHealthText()).toBe('errored');
    expect(expressionChangedErrors()).toEqual([]);
  });

  it('sets no error of the failed load when a new definition removes the widget before the microtask runs', async () => {
    const { form, healthCount } = await mountAfterTheLoad();
    form.setData({ price: 2 });
    fixture.detectChanges();
    expect(creationAttempts).toBe(1);

    // With no await before it, this pass runs before the microtask, and destroys the widget
    // directive.
    form.replaceDefinition(rootLayout([]));
    fixture.detectChanges();
    await afterMicrotasks();

    expect(form['context'].store.getState().formHealth).toEqual({ status: 'ok' });
    expect(fixture.componentInstance.healths.slice(healthCount)).toEqual([]);
  });

  it('sets no error of the failed load when a new definition gives the widget another type before the microtask runs', async () => {
    const { form, healthCount } = await mountAfterTheLoad();
    form.setData({ price: 2 });
    fixture.detectChanges();
    expect(creationAttempts).toBe(1);

    // With no await before it, this pass runs before the microtask. It gives the widget directive
    // another identity, which starts a new load.
    form.replaceDefinition(rootLayout([totalWidget('text')]));
    fixture.detectChanges();
    await afterMicrotasks();
    fixture.detectChanges();

    expect(form['context'].store.getState().formHealth).toEqual({ status: 'ok' });
    expect(fixture.componentInstance.healths.slice(healthCount)).toEqual([]);
    expect(totalParagraph()?.textContent).toBe('Total: 2.00');
  });

  it('sets no error of a failed load when a new definition gives the widget a preloaded type whose component cannot be created, after a type that loaded on demand', async () => {
    const preloadedLoader = async (): Promise<Type<WithWidget>> => NeedsServiceComponent;
    await preloadFormWidgets({ widgetLoaders: { preloadedNeedsService: preloadedLoader } });
    const showErrors = recordShowErrors();
    fixture = TestBed.createComponent(FormHostComponent);
    fixture.componentInstance.config.set({
      formDef: rootLayout([totalWidget('onDemandText')]),
      widgetLoaders: {
        ...stubWidgetLoaders,
        // A new function, so no preload has loaded it.
        onDemandText: () => stubWidgetLoaders.text(),
        preloadedNeedsService: preloadedLoader,
      },
      data: { price: 2 },
    });
    fixture.detectChanges();
    await afterMicrotasks();
    fixture.detectChanges();
    expect(totalParagraph()?.textContent).toBe('Total: 2.00');
    const form = fixture.componentInstance.form();

    form.replaceDefinition(rootLayout([totalWidget('preloadedNeedsService')]));
    fixture.detectChanges();
    await afterMicrotasks();

    expect(creationAttempts).toBe(1);
    // As for any preloaded component, the error leaves the directive.
    expect(showErrors).toHaveLength(1);
    expect(String(showErrors[0])).toContain('ServiceWithoutProvider');
    expect(form['context'].store.getState().formHealth).toEqual({ status: 'ok' });
    expect(fixture.componentInstance.healths).toEqual([{ status: 'ok' }]);
  });
});
