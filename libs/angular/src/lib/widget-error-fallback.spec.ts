import { Component, computed, input, signal, type Type, viewChild } from '@angular/core';
import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import {
  type FormInitConfig,
  type FormWidget,
  preloadFormWidgets,
  type WidgetErrors,
  type WithWidget,
} from '@golemui/core';
import {
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  type MockInstance,
  vi,
} from 'vitest';
import { FormCoreComponent } from './components/form/form.component';
import { type WidgetErrorFallback } from './components/widget-error-fallback/widget-error-fallback.component';
import { noopValidators, renderRecords, stubWidgetLoaders } from './ssr.fixture';

type StubConfig = FormInitConfig<Type<WithWidget>>;

/** Fails while `price` is not a number. */
const TOTAL_TEXT = 'Total: {{ $form.price.toFixed(2) }}';

const totalAlert = (text = TOTAL_TEXT) => ({
  uid: 'total',
  kind: 'display',
  type: 'alert',
  props: { text },
});

const firstNameInput = { uid: 'firstName', kind: 'input', type: 'textinput', path: 'firstName' };

const rootLayout = (children: unknown[]) => ({
  form: { uid: 'root', kind: 'layout', type: 'flex', children },
});

const configWith = (
  children: unknown[],
  data: Record<string, unknown> = {},
  otherLoaders: Record<string, () => Promise<Type<WithWidget>>> = {},
): StubConfig => ({
  formDef: rootLayout(children),
  widgetLoaders: { ...stubWidgetLoaders, ...otherLoaders },
  data,
});

/** A loader that resolves when the test calls `resolve`. A new loader for each test. */
const deferredLoader = () => {
  const loader = {
    resolve: (_component: Type<WithWidget>) => undefined as void,
    load: () =>
      new Promise<Type<WithWidget>>((resolve) => {
        loader.resolve = resolve;
      }),
  };
  return loader;
};

/** Gives a load that ended time to run its continuation. */
const afterTheLoad = () => new Promise((resolve) => setTimeout(resolve, 0));

@Component({
  standalone: true,
  selector: 'gui-titled-widget-error',
  template: `<p class="titled-widget-error">{{ title() }}</p>`,
})
class TitledWidgetErrorComponent {
  error = input.required<Error>();
  widget = input.required<FormWidget<string>>();
  protected title = computed(
    () => (this.widget() as { props?: { title?: string } }).props?.title ?? '',
  );
}

@Component({
  standalone: true,
  selector: 'gui-custom-widget-error',
  template: `<p class="custom-widget-error">{{ widget().uid }}: {{ error().message }}</p>`,
})
class CustomWidgetErrorComponent {
  error = input.required<Error>();
  widget = input.required<FormWidget<string>>();
}

@Component({
  standalone: true,
  imports: [FormCoreComponent],
  template: `<gui-core-form
    [config]="config()"
    [validators]="validators"
    [widgetErrorFallback]="fallback()"
    (widgetErrors)="reports.push($event)"
  />`,
})
class FormHostComponent {
  config = signal<StubConfig>(configWith([]));
  fallback = signal<WidgetErrorFallback | undefined>(undefined);
  validators = noopValidators;
  reports: WidgetErrors[] = [];
  form = viewChild.required(FormCoreComponent);
}

let fixture: ComponentFixture<FormHostComponent>;
// Every fixture of a test, destroyed after the test.
const fixtures: ComponentFixture<unknown>[] = [];
let consoleError: MockInstance<typeof console.error>;

const mountForm = (config: StubConfig, fallback?: WidgetErrorFallback) => {
  fixture = TestBed.createComponent(FormHostComponent);
  fixtures.push(fixture);
  fixture.componentInstance.config.set(config);
  fixture.componentInstance.fallback.set(fallback);
  fixture.detectChanges();
  const form = () => fixture.componentInstance.form();
  return {
    setData: (data: Record<string, unknown>) => {
      form().setData(data);
      fixture.detectChanges();
    },
    replaceDefinition: (children: unknown[]) => {
      form().replaceDefinition(rootLayout(children));
      fixture.detectChanges();
    },
    errors: () => form()['context'].store.getState().instances.errors,
  };
};

const query = (selector: string) =>
  (fixture.nativeElement as HTMLElement).querySelector<HTMLElement>(selector);

const inputValue = (name: string) =>
  (fixture.nativeElement as HTMLElement).querySelector<HTMLInputElement>(`input[name="${name}"]`)
    ?.value;

const renderedUids = () => renderRecords.map((record) => record.uid);

const widgetErrorLines = () =>
  consoleError.mock.calls
    .map(([first]) => first)
    .filter(
      (first): first is string =>
        typeof first === 'string' && first.startsWith('[GolemUI] The widget '),
    );

beforeAll(async () => {
  await preloadFormWidgets({ widgetLoaders: stubWidgetLoaders });
});

beforeEach(() => {
  consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined);
});

afterEach(() => {
  for (const each of fixtures.splice(0)) {
    each.destroy();
  }
  renderRecords.length = 0;
  vi.restoreAllMocks();
});

describe('the fallback of a widget with an error and no computed values', () => {
  it('shows the default fallback in the place of the widget, creates no component of it, and the other widgets work', () => {
    mountForm(configWith([totalAlert(), firstNameInput], { firstName: 'Ada' }));

    const fallback = query('.gui-widget-error');
    expect(fallback?.getAttribute('role')).toBe('alert');
    expect(fallback?.textContent).toContain('alert[total]');
    expect(fallback?.textContent).toContain('[40] Failed to evaluate');
    expect(query('[id="total"]')).toBeNull();
    expect(renderedUids()).not.toContain('total');
    expect(inputValue('firstName')).toBe('Ada');
  });

  it('shows the widget when the data gives it values, and the fallback again for a new definition that has none', () => {
    const { setData, replaceDefinition } = mountForm(configWith([totalAlert()]));

    setData({ price: 2 });

    expect(query('.gui-widget-error')).toBeNull();
    expect(query('[id="total"]')?.textContent).toBe('Total: 2.00');

    replaceDefinition([totalAlert('Total: {{ $form.price.toUpperCase() }}')]);

    expect(query('.gui-widget-error')?.textContent).toContain('alert[total]');
    expect(query('[id="total"]')).toBeNull();

    replaceDefinition([totalAlert('Total: {{ $form.price }}')]);

    expect(query('.gui-widget-error')).toBeNull();
    expect(query('[id="total"]')?.textContent).toBe('Total: 2');
  });

  it('keeps the widget with the values of its last computation when it fails after one computation', () => {
    const { setData } = mountForm(configWith([totalAlert()], { price: 2 }));

    setData({ price: 'abc' });

    expect(query('.gui-widget-error')).toBeNull();
    expect(query('[id="total"]')?.textContent).toBe('Total: 2.00');
  });

  it('shows one fallback for a layout and renders none of its children', () => {
    mountForm(
      configWith([
        {
          uid: 'box',
          kind: 'layout',
          type: 'flex',
          props: { title: 'Box of {{ $form.title.toUpperCase() }}' },
          children: [{ uid: 'inner', kind: 'input', type: 'textinput', path: 'inner' }],
        },
      ]),
    );

    expect(query('.gui-widget-error')?.textContent).toContain('flex[box]');
    expect(fixture.nativeElement.querySelectorAll('.gui-widget-error')).toHaveLength(1);
    expect(query('input[name="inner"]')).toBeNull();
    expect(renderedUids()).not.toContain('inner');
  });

  it('gives a custom fallback the widget and an Error with the widget error as cause, the same Error while the entry is the same', () => {
    const { setData, errors } = mountForm(configWith([totalAlert()]), CustomWidgetErrorComponent);

    const custom = fixture.debugElement.query(By.directive(CustomWidgetErrorComponent))
      .componentInstance as CustomWidgetErrorComponent;
    const widgetError = errors()['total'];
    expect(custom.error()).toBeInstanceOf(Error);
    expect(custom.error().message).toBe(widgetError.message);
    expect((custom.error() as { cause?: unknown }).cause).toBe(widgetError);
    expect(custom.widget().uid).toBe('total');
    expect(custom.widget().type).toBe('alert');
    expect(query('.custom-widget-error')?.textContent).toContain('total: [40] ');
    expect(query('.gui-widget-error')).toBeNull();

    const firstError = custom.error();
    setData({ other: 1 });

    expect(errors()['total']).toBe(widgetError);
    expect(custom.error() === firstError).toBe(true);
  });

  it('shows the new fallback component when the input changes', () => {
    mountForm(configWith([totalAlert()]));
    expect(query('.gui-widget-error')).not.toBeNull();

    fixture.componentInstance.fallback.set(CustomWidgetErrorComponent);
    fixture.detectChanges();

    expect(query('.gui-widget-error')).toBeNull();
    expect(query('.custom-widget-error')?.textContent).toContain('total: [40] ');
  });

  it('puts the default fallback inside the element gui-widget-error-fallback, as a box with a red border', () => {
    mountForm(configWith([totalAlert()]));

    const fallback = query('.gui-widget-error');
    expect(fallback?.parentElement?.tagName).toBe('GUI-WIDGET-ERROR-FALLBACK');
    expect(fallback?.style.border).toBe('1px solid red');
    expect(fallback?.style.padding).toBe('4px');
  });

  it('shows the fallback of the new widget when a new definition gives the uid another type that has an error too', () => {
    const { replaceDefinition } = mountForm(configWith([totalAlert()]));
    expect(query('.gui-widget-error')?.textContent).toContain('alert[total]');

    replaceDefinition([{ ...totalAlert(), type: 'text' }]);

    expect(query('.gui-widget-error')?.textContent).toContain('text[total]');
    expect(fixture.nativeElement.querySelectorAll('.gui-widget-error')).toHaveLength(1);
  });

  it('gives a custom fallback the widget of a new definition that keeps the uid, the type and the error', () => {
    const titledAlert = (title: string) => ({
      ...totalAlert(),
      props: { text: TOTAL_TEXT, title },
    });
    const { replaceDefinition, errors } = mountForm(
      configWith([titledAlert('First title')]),
      TitledWidgetErrorComponent,
    );
    expect(query('.titled-widget-error')?.textContent).toBe('First title');
    const widgetError = errors()['total'];

    replaceDefinition([titledAlert('Second title')]);

    expect(errors()['total']).toBe(widgetError);
    expect(query('.titled-widget-error')?.textContent).toBe('Second title');
  });
});

describe('the fallback of a widget whose type is not loaded yet', () => {
  it('shows the fallback while the type loads, and keeps it without a component of the widget after the load', async () => {
    const loader = deferredLoader();
    mountForm(configWith([{ ...totalAlert(), type: 'slow' }], {}, { slow: loader.load }));
    expect(query('.gui-widget-error')?.textContent).toContain('slow[total]');

    loader.resolve(await stubWidgetLoaders.text());
    await afterTheLoad();
    fixture.detectChanges();

    expect(query('.gui-widget-error')?.textContent).toContain('slow[total]');
    expect(renderedUids()).not.toContain('total');
  });

  it('adds a fallback that it creates at the end of the load to the DOM with its content', async () => {
    const loader = deferredLoader();
    mountForm(configWith([{ ...totalAlert(), type: 'slow' }], { price: 2 }, { slow: loader.load }));
    expect(query('.gui-widget-error')).toBeNull();
    // A new definition whose text has no values, and no change detection pass until the load ends.
    fixture.componentInstance
      .form()
      .replaceDefinition(
        rootLayout([{ ...totalAlert('Total: {{ $form.price.toUpperCase() }}'), type: 'slow' }]),
      );
    // A MutationObserver runs before the change detection pass that Angular schedules.
    const firstFallbackText = new Promise<string>((resolve) => {
      const observer = new MutationObserver(() => {
        const fallback = query('gui-widget-error-fallback');
        if (fallback !== null) {
          observer.disconnect();
          resolve(fallback.textContent ?? '');
        }
      });
      observer.observe(fixture.nativeElement, { childList: true, subtree: true });
    });

    loader.resolve(await stubWidgetLoaders.text());

    expect(await firstFallbackText).toContain('slow[total]');
  });
});

describe('the widgetErrors output', () => {
  it('sends the empty report of a started form without errors, and nothing again for a check without a change', () => {
    mountForm(configWith([firstNameInput]));

    fixture.detectChanges();

    expect(fixture.componentInstance.reports).toEqual([{}]);
    expect(widgetErrorLines()).toEqual([]);
  });

  it('sends each new report, and writes one console line for each new error', () => {
    const { setData } = mountForm(configWith([totalAlert()]));

    setData({ price: 2 });
    setData({ price: 'abc' });
    setData({ price: 3 });

    expect(
      fixture.componentInstance.reports.map((report) =>
        Object.fromEntries(
          Object.entries(report).map(([uid, error]) => [uid, [error.code, error.hasGoodUpdate]]),
        ),
      ),
    ).toEqual([{ total: [40, false] }, {}, { total: [40, true] }, {}]);
    expect(widgetErrorLines()).toHaveLength(2);
    expect(widgetErrorLines()[0]).toMatch(/^\[GolemUI\] The widget "total" failed: \[40\] /);
  });

  it('sends the report of the started form before the calls that waited for the start', () => {
    const formFixture = TestBed.createComponent(FormCoreComponent);
    fixtures.push(formFixture);
    formFixture.componentRef.setInput('config', configWith([totalAlert()]));
    formFixture.componentRef.setInput('validators', noopValidators);
    const reports: WidgetErrors[] = [];
    formFixture.componentInstance['widgetErrors'].subscribe((report) => reports.push(report));
    // A setHealth call first, so the setData call is not part of the start data.
    formFixture.componentInstance.setHealth({ status: 'ok' });
    formFixture.componentInstance.setData({ price: 2 });

    formFixture.detectChanges();

    expect(reports.map((report) => Object.keys(report))).toEqual([['total'], []]);
  });
});
