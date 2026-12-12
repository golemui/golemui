import { Component, signal, type Type, viewChild } from '@angular/core';
import { type ComponentFixture, TestBed } from '@angular/core/testing';
import {
  type FormHealth,
  type FormInitConfig,
  preloadFormWidgets,
  type WithWidget,
} from '@golemui/core';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { FormCoreComponent } from './components/form/form.component';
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

const couldNotBeLoaded: FormHealth = {
  status: 'errored',
  code: 30,
  message: '[30] Widget "flaky" could not be loaded',
};

let fixture: ComponentFixture<FormHostComponent>;

const lastNameInput = () =>
  (fixture.nativeElement as HTMLElement).querySelector<HTMLInputElement>('input[name="lastName"]');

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
