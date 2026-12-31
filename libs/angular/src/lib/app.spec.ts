import {
  Component,
  ErrorHandler,
  inject,
  input,
  NgZone,
  provideZoneChangeDetection,
  signal,
  type Type,
  viewChild,
  ViewContainerRef,
  type ViewRef,
} from '@angular/core';
import { type ComponentFixture, TestBed } from '@angular/core/testing';
import type { AppHealth } from '@golemui/apps/runtime';
import {
  type FormWidget,
  identityTranslator,
  preloadFormWidgets,
  type WithWidget,
} from '@golemui/core';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  appWidgetLoaders,
  openSubscriptions,
  pageBody,
  type RecordedRuntime,
  recordedRuntime,
  startsAndStops,
  switchingTranslator,
  TestAppComponent,
} from './app.fixture';
import { WidgetSetAppComponent } from './components/app/widget-set-app.component';
import { FormCoreComponent } from './components/form/form.component';
import { provideWidgetSet } from './components/form/widget-set-form.component';
import { buildConfig, type InputAdapter, lastAdapter, noopValidators } from './ssr.fixture';

/**
 * The component that shows a running page body. The browser tests of `@golemui/ui-testing` check it
 * with real widgets. These specs check what only Angular has, and the calls to the runtime.
 *
 * Run: npx vitest run --config libs/angular/vite.config.mts src/lib/app.spec.ts
 */

type Props = { runtime: RecordedRuntime | undefined } & {
  [Name in Exclude<keyof TestAppComponent, 'runtime'>]?: ReturnType<TestAppComponent[Name]>;
};

let container: HTMLElement;
let onError: ReturnType<typeof vi.fn>;
let consoleError: ReturnType<typeof vi.spyOn>;

/** Draws in the zone, as an app does. */
const draw = () => TestBed.inject(NgZone).run(() => TestBed.tick());

/** Draws, waits for the work of the runtime, and draws again. */
const settle = async () => {
  draw();
  await Promise.resolve();
  draw();
};

const mount = async <Host>(host: Type<Host>): Promise<ComponentFixture<Host>> => {
  const fixture = TestBed.createComponent(host);
  container = fixture.nativeElement;
  fixture.autoDetectChanges();
  await settle();
  return fixture;
};

/** Mounts the component. The result gives it new props. */
const show = async (props: Props) => {
  const fixture = TestBed.createComponent(TestAppComponent);
  container = fixture.nativeElement;
  const update = async (next: Partial<Props>) => {
    Object.entries(next).forEach(([name, value]) => fixture.componentRef.setInput(name, value));
    await settle();
  };
  Object.entries(props).forEach(([name, value]) => fixture.componentRef.setInput(name, value));
  fixture.autoDetectChanges();
  await settle();
  return { update, destroy: () => fixture.destroy() };
};

const query = <E extends Element = HTMLElement>(selector: string) =>
  container.querySelector<E>(selector);
const surface = () => query('.gui-app-surface');
const nameInput = () => query<HTMLInputElement>('input[name="name"]');
const errorBox = () => query('.gui-app-error');
const typeName = async (name: string) => {
  lastAdapter<InputAdapter<string>>('name').onValueChanged(name);
  await settle();
};
const lines = () => consoleError.mock.calls.map((call: unknown[]) => String(call[0]));

/**
 * jsdom has no layout, so it has no `ResizeObserver`. The result does what the browser does when an
 * element leaves the document or comes back.
 */
const stubSizes = () => {
  const listeners = new Set<() => void>();
  vi.stubGlobal(
    'ResizeObserver',
    class {
      constructor(private readonly onResize: () => void) {}
      observe = () => listeners.add(this.onResize);
      disconnect = () => listeners.delete(this.onResize);
    },
  );
  return async () => {
    listeners.forEach((onResize) => onResize());
    await settle();
  };
};

/** An own widget: a line. */
@Component({ selector: 'gui-stub-rule', template: '<hr />' })
class RuleComponent implements WithWidget {
  widget!: FormWidget<string>;
}

beforeAll(async () => {
  await preloadFormWidgets({ widgetLoaders: appWidgetLoaders });
});

beforeEach(() => {
  consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined);
  onError = vi.fn();
  TestBed.configureTestingModule({
    // The `ErrorHandler` below records them.
    rethrowApplicationErrors: false,
    providers: [
      provideZoneChangeDetection(),
      { provide: ErrorHandler, useValue: { handleError: onError } },
    ],
  });
});

afterEach(() => {
  TestBed.resetTestingModule();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

it('is empty with no runtime', async () => {
  await show({ runtime: undefined });

  expect(query('gui-widget-set-app')?.childElementCount).toBe(0);
});

it('says what is missing in a widget set that has only the parts of a form', () => {
  @Component({
    imports: [WidgetSetAppComponent],
    providers: [
      provideWidgetSet({ widgetLoaders: appWidgetLoaders, validators: () => noopValidators }),
    ],
    template: `<gui-widget-set-app [runtime]="undefined" />`,
  })
  class FormWidgetSetHost {}

  expect(() => TestBed.createComponent(FormWidgetSetHost)).toThrow(
    'needs a widget set with `dialog`, `leaveDialog` and `showMessage`',
  );
});

describe('the life of the runtime', () => {
  it('starts after the first draw and after the subscription, and stops with the component', async () => {
    let drawnAtStart = '';
    const runtime = recordedRuntime(pageBody, { data: { name: 'Ada' } }, () => {
      drawnAtStart = document.body.textContent ?? '';
    });

    const { destroy } = await show({ runtime });

    expect(drawnAtStart).toContain('Hello Ada');
    expect(runtime.calls.indexOf('subscribe')).toBeLessThan(runtime.calls.indexOf('start'));
    expect(startsAndStops(runtime)).toEqual(['start']);

    destroy();
    expect(startsAndStops(runtime)).toEqual(['start', 'stop']);
    expect(openSubscriptions(runtime)).toBe(0);
  });

  it('runs the callbacks of the host in the zone of Angular', async () => {
    const zones: boolean[] = [];
    const runtime = recordedRuntime(pageBody, {}, () => zones.push(NgZone.isInAngularZone()));

    await show({ runtime });

    expect(zones).toEqual([true]);
  });

  it.each([
    { how: 'with its state', isAtOnce: false },
    { how: 'at once', isAtOnce: true },
  ])('stops when a callback of the start removes the component $how', async ({ isAtOnce }) => {
    const isShown = signal(true);
    const runtime = recordedRuntime(pageBody, {}, () => {
      isShown.set(false);
      if (isAtOnce) {
        fixture.componentInstance.views().clear();
      }
    });
    @Component({
      imports: [TestAppComponent],
      template: `<ng-container #views /><ng-template #app
          ><gui-test-app [runtime]="runtime"
        /></ng-template>
        @if (!isAtOnce && isShown()) {
          <gui-test-app [runtime]="runtime" />
        }`,
    })
    class Host {
      runtime = runtime;
      isShown = isShown;
      isAtOnce = isAtOnce;
      app = viewChild.required<any>('app');
      views = viewChild.required('views', { read: ViewContainerRef });
    }
    const fixture = TestBed.createComponent(Host);
    container = fixture.nativeElement;
    fixture.autoDetectChanges();
    if (isAtOnce) {
      fixture.componentInstance.views().createEmbeddedView(fixture.componentInstance.app());
    }
    await settle();

    expect(query('gui-test-app')).toBeNull();
    expect(startsAndStops(runtime)).toEqual(['start', 'stop']);
    expect(openSubscriptions(runtime)).toBe(0);
  });

  it('gives an error of the start to the host, and keeps no subscription', async () => {
    const runtime = recordedRuntime(pageBody, {}, () => {
      throw new Error('No start');
    });

    await show({ runtime });

    expect(onError.mock.calls.map(([error]) => (error as Error).message)).toEqual(['No start']);
    expect(startsAndStops(runtime)).toEqual(['start']);
    expect(openSubscriptions(runtime)).toBe(0);
  });

  it('stops the runtime before it starts another one, and keeps no element of it', async () => {
    const first = recordedRuntime(pageBody, { data: { name: 'Ada' } });
    const second = recordedRuntime(pageBody, { data: { name: 'Grace' } }, () => {
      expect(startsAndStops(first)).toEqual(['start', 'stop']);
    });
    const { update } = await show({ runtime: first });
    const nameElement = nameInput();

    await update({ runtime: second });
    expect(nameInput()?.value).toBe('Grace');
    expect(nameInput()).not.toBe(nameElement);
    expect(startsAndStops(second)).toEqual(['start']);

    await update({ runtime: undefined });
    expect(query('gui-widget-set-app')?.childElementCount).toBe(0);
    expect(startsAndStops(second)).toEqual(['start', 'stop']);
  });

  it('goes from one component to the one beside it in one render, and is started after it', async () => {
    const first = recordedRuntime();
    const second = recordedRuntime(pageBody, { name: 'other', data: { name: 'Grace' } });
    @Component({
      imports: [TestAppComponent],
      template: `@for (runtime of runtimes(); track $index) {
        <gui-test-app [runtime]="runtime" />
      }`,
    })
    class Host {
      runtimes = signal<(RecordedRuntime | undefined)[]>([first, second, undefined]);
    }
    const { componentInstance } = await mount(Host);

    componentInstance.runtimes.set([second, undefined, first]);
    await settle();

    expect(nameInput()?.value).toBe('Grace');
    for (const { page } of [first, second]) {
      page.setError({ message: 'Offline' });
    }
    await settle();
    expect(container.querySelectorAll('.gui-app-error')).toHaveLength(2);
    expect(startsAndStops(first).at(-1)).toBe('start');
    expect(startsAndStops(second).at(-1)).toBe('start');
  });

  it('does not start again after a change of a signal that a callback of the start read', async () => {
    const user = signal('Ada');
    const read: string[] = [];
    const runtime = recordedRuntime(pageBody, {}, () => read.push(user()));
    await show({ runtime });

    user.set('Grace');
    await settle();

    expect(read).toEqual(['Ada']);
    expect(startsAndStops(runtime)).toEqual(['start']);
  });

  it('starts when its elements come into the document after the first draw', async () => {
    const changeSize = stubSizes();
    const runtime = recordedRuntime();
    const fixture = TestBed.createComponent(TestAppComponent);
    container = fixture.nativeElement;
    container.remove();
    fixture.componentRef.setInput('runtime', runtime);
    fixture.autoDetectChanges();
    await settle();
    expect(startsAndStops(runtime)).toEqual([]);

    document.body.append(container);
    await changeSize();

    expect(startsAndStops(runtime)).toEqual(['start']);
  });

  it('stops while a detached view has the component out of the document, and shows the page of now after it', async () => {
    const changeSize = stubSizes();
    const runtime = recordedRuntime();
    @Component({
      imports: [TestAppComponent],
      template: `<ng-container #views /><ng-template #app
          ><gui-test-app [runtime]="runtime"
        /></ng-template>`,
    })
    class Host {
      runtime = runtime;
      app = viewChild.required<any>('app');
      views = viewChild.required('views', { read: ViewContainerRef });
    }
    const { componentInstance } = await mount(Host);
    const views = componentInstance.views();
    views.createEmbeddedView(componentInstance.app());
    await settle();
    await typeName('Ada');
    const nameElement = nameInput();

    const view = views.detach() as ViewRef;
    await changeSize();
    expect(startsAndStops(runtime)).toEqual(['start', 'stop']);
    expect(openSubscriptions(runtime)).toBe(0);
    runtime.page.setError({ message: 'Offline' });

    views.insert(view);
    await changeSize();
    expect(startsAndStops(runtime)).toEqual(['start', 'stop', 'start']);
    expect(errorBox()?.textContent).toBe('Offline');
    expect(nameInput()).toBe(nameElement);
    expect(nameElement?.value).toBe('Ada');
  });
});

describe('the form of the page', () => {
  it('gives its submit and its events to the runtime', async () => {
    const onSubmit = vi.fn();
    const onEvent = vi.fn();
    const [name, ...others] = pageBody;
    const runtime = recordedRuntime([{ ...name, on: { change: 'nameChanged' } }, ...others], {
      onSubmit,
      onEvent,
    });
    await show({ runtime });

    await typeName('Ada');
    query('form')?.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    await settle();

    expect(onEvent.mock.calls.map(([event]) => event.name)).toEqual(['nameChanged']);
    expect(onSubmit.mock.calls).toEqual([[{ name: 'Ada' }]]);
  });

  it('does not take the submit of a form component inside an own widget for its own', async () => {
    const onSubmit = vi.fn();
    const innerSubmit = vi.fn();
    @Component({
      imports: [FormCoreComponent],
      template: `<gui-core-form
        [config]="config"
        [validators]="validators"
        (formSubmit)="innerSubmit()"
      />`,
    })
    class InnerFormComponent implements WithWidget {
      widget!: FormWidget<string>;
      config = { ...buildConfig(), formName: 'inner' };
      validators = noopValidators;
      innerSubmit = innerSubmit;
    }
    const runtime = recordedRuntime([{ kind: 'display', type: 'acme-widget', uid: 'inner' }], {
      onSubmit,
    });
    await show({
      runtime,
      customWidgetLoaders: { 'acme-widget': async () => InnerFormComponent },
    });
    await vi.waitFor(async () => {
      await settle();
      expect(query('#inner')).not.toBeNull();
    });

    query('#inner')?.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    await settle();

    expect(innerSubmit).toHaveBeenCalledTimes(1);
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it('builds no widget again for new maps with the same values', async () => {
    const markdown = () => '';
    const loadWidget = async () => RuleComponent;
    const maps = () => ({
      dependencies: { markdown },
      customWidgetLoaders: { 'acme-widget': loadWidget },
      itemRenderers: {},
    });
    const { update } = await show({ runtime: recordedRuntime(), ...maps() });
    const nameElement = nameInput();

    await update(maps());

    expect(nameElement).not.toBeNull();
    expect(nameInput()).toBe(nameElement);
  });

  it('draws nothing of the page before the code of the widgets is there, for two seconds at most', async () => {
    vi.useFakeTimers();
    let sendCode!: (widget: Type<WithWidget>) => void;
    const code = new Promise<Type<WithWidget>>((resolve) => (sendCode = resolve));
    const runtime = recordedRuntime([
      ...pageBody,
      { kind: 'display', type: 'acme-widget', uid: 'late' },
    ]);
    // A page before it, with the same name. The wait is for each runtime.
    const { update } = await show({ runtime: recordedRuntime() });
    expect(surface()).not.toBeNull();

    await update({ runtime, customWidgetLoaders: { 'acme-widget': () => code } });
    expect(startsAndStops(runtime)).toEqual(['start']);

    await vi.advanceTimersByTimeAsync(1999);
    await settle();
    expect(surface()).toBeNull();

    await vi.advanceTimersByTimeAsync(1);
    await settle();
    expect(nameInput()).not.toBeNull();
    expect(query('hr')).toBeNull();

    sendCode(RuleComponent);
    await vi.advanceTimersByTimeAsync(0);
    await settle();
    expect(query('hr')).not.toBeNull();
  });

  it('ends the wait for the code of the widgets when the page goes away', async () => {
    const { update } = await show({ runtime: undefined });
    vi.useFakeTimers();
    await update({
      runtime: recordedRuntime([{ kind: 'display', type: 'acme-widget', uid: 'late' }]),
      customWidgetLoaders: { 'acme-widget': () => new Promise(() => undefined) },
    });
    await vi.advanceTimersByTimeAsync(100);
    expect(vi.getTimerCount()).toBe(1);

    await update({ runtime: undefined });
    await vi.advanceTimersByTimeAsync(100);
    expect(vi.getTimerCount()).toBe(0);
  });
});

describe('the error of the page', () => {
  it('stands before the page, which is inert, and writes nothing to the console', async () => {
    const runtime = recordedRuntime();
    await show({ runtime });
    await typeName('Ada');
    const nameElement = nameInput();

    runtime.page.setError({ message: 'Offline' });
    await settle();
    expect(errorBox()?.getAttribute('role')).toBe('alert');
    expect(errorBox()?.textContent).toBe('Offline');
    expect(errorBox()?.nextElementSibling).toBe(surface());
    // jsdom has no property `inert`, as an older browser.
    expect(surface()?.hasAttribute('inert')).toBe(true);
    expect(surface()?.hidden).toBe(false);

    runtime.page.setError(null);
    await settle();
    expect(errorBox()).toBeNull();
    expect(surface()?.hasAttribute('inert')).toBe(false);
    expect(nameInput()).toBe(nameElement);
    expect(nameElement?.value).toBe('Ada');
    expect(consoleError).not.toHaveBeenCalled();
  });

  it('hides the page for a fault of the library, and the console has the technical text', async () => {
    const runtime = recordedRuntime();
    await show({ runtime });

    runtime.view.surfaces()[0].store.dispatch({
      type: 'SET_FORM_HEALTH',
      payload: { formHealth: { status: 'errored', message: 'Token 42', code: 20 } },
    });
    await settle();

    expect(errorBox()?.textContent).toBe('This page cannot be shown.');
    expect(surface()?.hidden).toBe(true);
    expect(consoleError.mock.calls).toEqual([['GolemUI form failed to initialize:', 'Token 42']]);
  });

  it.each([
    { lang: 'ar', dir: 'rtl' },
    { lang: 'es', dir: 'ltr' },
    { lang: undefined, dir: null },
  ])('has the direction $dir for the language $lang', async ({ lang, dir }) => {
    const localization = lang === undefined ? undefined : identityTranslator(lang);
    const runtime = recordedRuntime(pageBody, { localization });
    runtime.page.setError({ message: 'Offline' });

    await show({ runtime });

    expect(errorBox()?.getAttribute('dir')).toBe(dir);
  });

  it('has the own view of the host with the health, in the place of the box', async () => {
    @Component({ template: `<h1>{{ health().code }}: {{ health().message }}</h1>` })
    class OwnErrorView {
      health = input.required<AppHealth>();
    }
    const runtime = recordedRuntime();
    runtime.page.setError({ message: 'Offline', code: 1200 });

    const { update } = await show({ runtime, errorView: OwnErrorView });
    expect(query('h1')?.textContent).toBe('1200: Offline');
    expect(errorBox()).toBeNull();
    expect(surface()?.hasAttribute('inert')).toBe(true);

    await update({ errorView: undefined });
    expect(query('h1')).toBeNull();
    expect(errorBox()?.textContent).toBe('Offline');
  });

  it('has the box when the own view throws, keeps the page, and tries the view again', async () => {
    @Component({ template: `<h1>{{ text() }}</h1>` })
    class ThrowingErrorView {
      health = input.required<AppHealth>();
      text(): string {
        if (this.health().message === 'Offline') {
          throw new Error('No view');
        }
        return this.health().message ?? '';
      }
    }
    const runtime = recordedRuntime();
    await show({ runtime, errorView: ThrowingErrorView });
    await typeName('Ada');
    const nameElement = nameInput();

    runtime.page.setError({ message: 'Offline' });
    await settle();
    expect(errorBox()?.textContent).toBe('Offline');
    expect(query('h1')).toBeNull();
    expect(nameInput()).toBe(nameElement);
    expect(lines()).toEqual(['Error: No view']);
    expect(onError).not.toHaveBeenCalled();

    runtime.page.setError({ message: 'Busy' });
    await settle();
    expect(query('h1')?.textContent).toBe('Busy');
    expect(errorBox()).toBeNull();
    expect(nameInput()).toBe(nameElement);
    expect(startsAndStops(runtime)).toEqual(['start']);
  });

  it('keeps the own view when a handler of it fails, and the host gets this error', async () => {
    @Component({ template: `<button class="retry" (click)="retry()">Retry</button>` })
    class RetryErrorView {
      health = input.required<AppHealth>();
      retry() {
        throw new Error('Still offline');
      }
    }
    const runtime = recordedRuntime();
    runtime.page.setError({ message: 'Offline' });
    await show({ runtime, errorView: RetryErrorView });

    query('.retry')?.click();
    await settle();

    expect(onError.mock.calls.map(([error]) => (error as Error).message)).toEqual([
      'Still offline',
    ]);
    expect(query('.retry')).not.toBeNull();
    expect(errorBox()).toBeNull();
  });

  it('gives the own view the services of the place of the component', async () => {
    class SalesTeam {
      readonly phone = '555-0100';
    }
    @Component({ template: `<h1>{{ team.phone }}</h1>` })
    class TeamErrorView {
      health = input.required<AppHealth>();
      team = inject(SalesTeam);
    }
    @Component({
      imports: [TestAppComponent],
      providers: [SalesTeam],
      template: `<gui-test-app [runtime]="runtime" [errorView]="errorView" />`,
    })
    class Host {
      runtime = recordedRuntime();
      errorView = TeamErrorView;
    }
    const { componentInstance } = await mount(Host);

    componentInstance.runtime.page.setError({ message: 'Offline' });
    await settle();

    expect(query('h1')?.textContent).toBe('555-0100');
  });
});

describe('the error of one widget', () => {
  const brokenBody = [
    ...pageBody,
    { kind: 'display', type: 'text', uid: 'price', props: { text: '{{ $fn.price() }}' } },
  ];
  const functions = {
    price: () => {
      throw new Error('No price');
    },
  };

  it('has the text of the language now, and an own view builds no widget again', async () => {
    const { localization, change } = switchingTranslator({
      es: { 'golemui.app.widgetError': 'Sin parte' },
    });
    const runtime = recordedRuntime(brokenBody, { functions, localization });
    const { update } = await show({ runtime });
    const nameElement = nameInput();
    expect(query('.gui-app-widget-error')?.textContent).toBe('This part cannot be shown.');
    expect(query('.gui-app-widget-error')?.hasAttribute('role')).toBe(false);

    change('es');
    await settle();
    expect(query('.gui-app-widget-error')?.textContent).toBe('Sin parte');

    @Component({ template: `<i>{{ widget().uid }} is missing</i>` })
    class OwnWidgetErrorView {
      error = input.required<Error>();
      widget = input.required<FormWidget<string>>();
    }
    await update({ widgetErrorView: OwnWidgetErrorView });
    expect(query('i')?.textContent).toBe('price is missing');
    expect(query('.gui-app-widget-error')).toBeNull();
    expect(nameInput()).toBe(nameElement);
  });
});
