import { Component, signal, type Type, viewChild } from '@angular/core';
import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import {
  type FormEvent,
  type FormInitConfig,
  preloadFormWidgets,
  type WithWidget,
} from '@golemui/core';
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { FormCoreComponent } from './components/form/form.component';
import {
  provideWidgetSet,
  WidgetSetFormComponent,
} from './components/form/widget-set-form.component';
import {
  type DisplayAdapter,
  type InputAdapter,
  lastAdapter,
  noopValidators,
  recordedAdapters,
  stubWidgetLoaders,
} from './ssr.fixture';

/**
 * `replaceDefinition` of the Angular forms: the order of the calls before the start, and what a
 * widget keeps. The shared Cypress tests (`runReplaceDefinitionTests`) check the same in a
 * browser with the GolemUI widgets.
 *
 * Run: npx vitest run --config libs/angular/vite.config.mts src/lib/replace-definition.spec.ts
 */

type StubConfig = FormInitConfig<Type<WithWidget>>;
type WidgetJson = Record<string, unknown>;

// Preloaded in `beforeAll`: the directive creates the widgets in the same pass.
const preloadedLoaders = stubWidgetLoaders as StubConfig['widgetLoaders'];
// The same classes behind other loader functions, which nothing preloads: each widget loads its
// class first.
const lazyLoaders = Object.fromEntries(
  Object.entries(stubWidgetLoaders).map(([type, load]) => [type, () => load()]),
) as StubConfig['widgetLoaders'];

const textInput = (uid: string, extra: WidgetJson = {}): WidgetJson => ({
  uid,
  kind: 'input',
  type: 'textinput',
  path: uid,
  label: uid,
  on: { load: `${uid}Loaded`, change: `${uid}Changed` },
  ...extra,
});

const formOf = (children: WidgetJson[]) => ({
  form: { uid: 'root', kind: 'layout', type: 'flex', children },
});

const firstName = textInput('firstName');
const lastName = textInput('lastName');
const note: WidgetJson = {
  uid: 'note',
  kind: 'display',
  type: 'text',
  props: { text: 'Note' },
  on: { click: 'noteClicked' },
};

const coreStoreState = (form: FormCoreComponent) => form['context'].store.getState();

/** The adapters that the widgets with this uid started, the first one first. */
const adaptersOf = (uid: string) =>
  recordedAdapters.filter((record) => record.uid === uid).map((record) => record.adapter);

/** Records the names of the form events of a core form, in order. */
const recordFormEvents = (form: FormCoreComponent) => {
  const names: string[] = [];
  form['formEvent'].subscribe((event: FormEvent) => names.push(event.name));
  return names;
};

beforeAll(async () => {
  await preloadFormWidgets({ widgetLoaders: preloadedLoaders });
});

afterEach(() => {
  TestBed.resetTestingModule();
  recordedAdapters.length = 0;
});

describe('replaceDefinition on gui-core-form before the start', () => {
  const createForm = (formDef: StubConfig['formDef'], data: Record<string, unknown> = {}) => {
    const fixture = TestBed.createComponent(FormCoreComponent);
    fixture.componentRef.setInput('config', {
      formDef,
      widgetLoaders: preloadedLoaders,
      data,
    } satisfies StubConfig);
    fixture.componentRef.setInput('validators', noopValidators);
    return fixture;
  };

  it('starts with a definition sent before the start, and no widget of config.formDef starts', () => {
    const fixture = createForm(formOf([firstName]));
    const events = recordFormEvents(fixture.componentInstance);

    fixture.componentInstance.replaceDefinition(formOf([lastName]));
    fixture.detectChanges();

    expect(adaptersOf('firstName')).toEqual([]);
    expect(adaptersOf('lastName')).toHaveLength(1);
    expect(events).toEqual(['lastNameLoaded']);
  });

  it('removes a value that a definition sent after a setData call does not have', () => {
    const fixture = createForm(formOf([firstName, lastName]));

    fixture.componentInstance.setData({ firstName: 'Ada', lastName: 'Lovelace' });
    fixture.componentInstance.replaceDefinition(formOf([firstName]));
    fixture.detectChanges();

    expect(coreStoreState(fixture.componentInstance).data).toEqual({ firstName: 'Ada' });
  });

  it('keeps every value of a setData call sent after the definition', () => {
    const fixture = createForm(formOf([firstName, lastName]));

    fixture.componentInstance.replaceDefinition(formOf([firstName]));
    fixture.componentInstance.setData({ firstName: 'Ada', lastName: 'Lovelace' });
    fixture.detectChanges();

    expect(coreStoreState(fixture.componentInstance).data).toEqual({
      firstName: 'Ada',
      lastName: 'Lovelace',
    });
  });

  it('returns from getData the data of the last setData call that waits', () => {
    const fixture = createForm(formOf([firstName]), { firstName: 'Config' });

    fixture.componentInstance.setData({ firstName: 'Ada' });
    fixture.componentInstance.replaceDefinition(formOf([lastName]));
    fixture.componentInstance.setData({ firstName: 'Grace' });

    expect(fixture.componentInstance.getData()).toEqual({ firstName: 'Grace' });
  });
});

describe('replaceDefinition on gui-widget-set-form before the view is ready', () => {
  const createWidgetSetForm = (formDef: StubConfig['formDef']) => {
    TestBed.configureTestingModule({
      providers: [
        provideWidgetSet({ widgetLoaders: stubWidgetLoaders, validators: () => noopValidators }),
      ],
    });
    const fixture = TestBed.createComponent(WidgetSetFormComponent);
    fixture.componentRef.setInput('config', { formDef, data: {} });
    return fixture;
  };

  const innerForm = (fixture: ComponentFixture<WidgetSetFormComponent>) =>
    fixture.debugElement.query(By.directive(FormCoreComponent))
      .componentInstance as FormCoreComponent;

  it('passes the calls to the inner form in call order', () => {
    const removed = createWidgetSetForm(formOf([firstName, lastName]));
    removed.componentInstance.setData({ firstName: 'Ada', lastName: 'Lovelace' });
    removed.componentInstance.replaceDefinition(formOf([firstName]));
    removed.detectChanges();
    expect(coreStoreState(innerForm(removed)).data).toEqual({ firstName: 'Ada' });

    TestBed.resetTestingModule();
    const kept = createWidgetSetForm(formOf([firstName, lastName]));
    kept.componentInstance.replaceDefinition(formOf([firstName]));
    kept.componentInstance.setData({ firstName: 'Ada', lastName: 'Lovelace' });
    kept.detectChanges();
    expect(coreStoreState(innerForm(kept)).data).toEqual({
      firstName: 'Ada',
      lastName: 'Lovelace',
    });
  });

  it('returns from getData the data of the last setData call that waits', () => {
    const fixture = createWidgetSetForm(formOf([firstName]));

    fixture.componentInstance.setData({ firstName: 'Ada' });
    fixture.componentInstance.replaceDefinition(formOf([lastName]));
    fixture.componentInstance.setData({ firstName: 'Grace' });

    expect(fixture.componentInstance.getData()).toEqual({ firstName: 'Grace' });
  });
});

@Component({
  standalone: true,
  imports: [FormCoreComponent],
  template: `<gui-core-form [config]="config()" [validators]="validators" />`,
})
class FormHostComponent {
  config = signal<StubConfig>({ formDef: formOf([]), widgetLoaders: preloadedLoaders });
  validators = noopValidators;
  form = viewChild.required(FormCoreComponent);
}

describe.each([
  { loading: 'preloaded', widgetLoaders: preloadedLoaders },
  { loading: 'loaded on demand', widgetLoaders: lazyLoaders },
])('replaceDefinition on a form whose widgets are $loading', ({ widgetLoaders }) => {
  let fixture: ComponentFixture<FormHostComponent>;

  // Change detection and a task, a few times: a widget loaded on demand takes one task for each
  // level of layouts.
  const settle = async () => {
    for (let pass = 0; pass < 4; pass++) {
      fixture.detectChanges();
      await new Promise((resolve) => setTimeout(resolve));
    }
    fixture.detectChanges();
  };

  const mountForm = async (formDef: StubConfig['formDef']) => {
    fixture = TestBed.createComponent(FormHostComponent);
    fixture.componentInstance.config.set({ formDef, widgetLoaders });
    await settle();
    const form = fixture.componentInstance.form();
    const replaceDefinition = async (next: StubConfig['formDef']) => {
      form.replaceDefinition(next);
      await settle();
    };
    return { form, replaceDefinition };
  };

  const inputElement = (uid: string) =>
    (fixture.nativeElement as HTMLElement).querySelector<HTMLInputElement>(`input#${uid}`);

  it('keeps the element and the adapter of a widget that stays, and sends no second load event', async () => {
    const { form, replaceDefinition } = await mountForm(formOf([firstName]));
    const element = inputElement('firstName');
    const adapter = lastAdapter<InputAdapter<string>>('firstName');
    const events = recordFormEvents(form);

    await replaceDefinition(formOf([textInput('firstName', { label: 'Given name' }), lastName]));

    expect(element).not.toBeNull();
    expect(inputElement('firstName')).toBe(element);
    expect(adaptersOf('firstName')).toEqual([adapter]);
    expect(element?.dataset['label']).toBe('Given name');
    expect(inputElement('lastName')).not.toBeNull();
    expect(events).toEqual(['lastNameLoaded']);
  });

  it('gives a widget a new element when its path changes, and it sends load again', async () => {
    const { form, replaceDefinition } = await mountForm(formOf([firstName]));
    const element = inputElement('firstName');
    const events = recordFormEvents(form);

    await replaceDefinition(formOf([textInput('firstName', { path: 'givenName' })]));

    expect(inputElement('firstName')).not.toBeNull();
    expect(inputElement('firstName')).not.toBe(element);
    expect(adaptersOf('firstName')).toHaveLength(2);
    expect(events).toEqual(['firstNameLoaded']);
  });

  it('gives a widget a new component when its type changes', async () => {
    const { replaceDefinition } = await mountForm(formOf([firstName]));

    await replaceDefinition(
      formOf([{ uid: 'firstName', kind: 'action', type: 'button', label: 'Go' }]),
    );

    const host = fixture.nativeElement as HTMLElement;
    expect(host.querySelector('gui-stub-textinput')).toBeNull();
    expect(host.querySelector('gui-stub-button')).not.toBeNull();
  });

  it('removes from templateData a prop that the new definition removes', async () => {
    const { replaceDefinition } = await mountForm(
      formOf([textInput('firstName', { props: { placeholder: 'Ada' } })]),
    );
    const adapter = lastAdapter<InputAdapter<string>>('firstName');
    expect(adapter.templateData()['placeholder']).toBe('Ada');

    await replaceDefinition(formOf([firstName]));

    expect(adapter.templateData()).not.toHaveProperty('placeholder');
  });

  it('sends the event name of the new definition from a widget that stays', async () => {
    const { form, replaceDefinition } = await mountForm(formOf([firstName]));
    const adapter = lastAdapter<InputAdapter<string>>('firstName');

    await replaceDefinition(formOf([textInput('firstName', { on: { change: 'renamed' } })]));
    const events = recordFormEvents(form);
    adapter.onValueChanged('Ada');

    expect(events).toEqual(['renamed']);
  });

  it('sends the click name of the new definition from a display that stays', async () => {
    const { form, replaceDefinition } = await mountForm(formOf([note]));
    const adapter = lastAdapter<DisplayAdapter>('note');

    await replaceDefinition(formOf([{ ...note, on: { click: 'noteOpened' } }]));
    const events = recordFormEvents(form);
    adapter.emitClick('detail');

    expect(events).toEqual(['noteOpened']);
  });

  it('gives no new templateData to a widget whose values are the same', async () => {
    const { replaceDefinition } = await mountForm(formOf([firstName]));
    const adapter = lastAdapter<InputAdapter<string>>('firstName');
    const templateData = adapter.templateData();

    await replaceDefinition(formOf([firstName, lastName]));

    expect(adapter.templateData()).toBe(templateData);
    expect(inputElement('lastName')).not.toBeNull();
  });
});
