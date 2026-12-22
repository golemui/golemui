// @vitest-environment jsdom
import {
  type FormEvent,
  type FormInitConfig,
  preloadFormWidgets,
  type WithWidget,
} from '@golemui/core';
import { safeDefine } from '@golemui/lit-utils';
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import {
  createFormComponent,
  type WidgetSetFormElement,
} from './components/form/createFormComponent';
import type { FormElement } from './components/form/form.element';
import {
  afterLitRenderSchedule,
  type DisplayAdapter,
  type InputAdapter,
  lastAdapter,
  noopValidators,
  recordedAdapters,
  renderRecords,
  stubWidgetLoaders,
} from './ssr.fixture';
import type { Type } from './utils/type';

/**
 * `replaceDefinition` of the Lit forms: the order of the calls before the start, and what a
 * widget keeps. The shared Cypress tests (`runReplaceDefinitionTests`) check the same in a
 * browser with the GolemUI widgets.
 *
 * Run: npx vitest run --config libs/lit/vite.config.ts src/lib/replace-definition.spec.ts
 */

type StubConfig = FormInitConfig<WithWidget>;
type WidgetJson = Record<string, unknown>;

// Preloaded in `beforeAll`: the widgets render inside `gui-widget`.
const preloadedLoaders = stubWidgetLoaders as unknown as StubConfig['widgetLoaders'];
// The same classes behind other loader functions, which nothing preloads: each widget loads its
// class, and `gui-widget` renders its element after the load.
const lazyLoaders = Object.fromEntries(
  Object.entries(stubWidgetLoaders).map(([type, load]) => [type, () => load()]),
) as unknown as StubConfig['widgetLoaders'];

const WidgetSetForm = createFormComponent<any>({
  widgetLoaders: stubWidgetLoaders as Record<string, () => Promise<Type<WithWidget>>>,
  validators: () => noopValidators,
});
safeDefine('replace-definition-spec-form', WidgetSetForm);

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

/** The names of the form events that bubble to `document.body`, in order. */
const recordFormEvents = () => {
  const names: string[] = [];
  const listener = (event: Event) => names.push((event as CustomEvent<FormEvent>).detail.name);
  document.body.addEventListener('formEvent', listener);
  return {
    names,
    stop: () => document.body.removeEventListener('formEvent', listener),
  };
};

/** The adapters that the widgets with this uid started, the first one first. */
const adaptersOf = (uid: string) =>
  recordedAdapters.filter((record) => record.uid === uid).map((record) => record.adapter);

let formEvents: ReturnType<typeof recordFormEvents>;

beforeAll(async () => {
  await preloadFormWidgets({ widgetLoaders: preloadedLoaders });
});

afterEach(() => {
  formEvents?.stop();
  document.body.innerHTML = '';
  recordedAdapters.length = 0;
  renderRecords.length = 0;
});

describe('replaceDefinition before the start of a form built by createFormComponent', () => {
  const createForm = (formDef: StubConfig['formDef'], data: Record<string, unknown> = {}) => {
    const form = document.createElement('replace-definition-spec-form') as WidgetSetFormElement;
    form.config = { formDef, data };
    return form;
  };
  const storeState = (form: WidgetSetFormElement) =>
    (form.querySelector('gui-core-form') as FormElement).context.store.getState();

  it('starts with a definition sent before the first update, and no widget of config.formDef starts', async () => {
    formEvents = recordFormEvents();
    const form = createForm(formOf([firstName]));

    form.replaceDefinition(formOf([lastName]));
    document.body.append(form);
    await afterLitRenderSchedule();

    expect(adaptersOf('firstName')).toEqual([]);
    expect(adaptersOf('lastName')).toHaveLength(1);
    expect(formEvents.names).toEqual(['lastNameLoaded']);
  });

  it('removes a value that a definition sent after a setData call does not have', async () => {
    const form = createForm(formOf([firstName, lastName]));

    form.setData({ firstName: 'Ada', lastName: 'Lovelace' });
    form.replaceDefinition(formOf([firstName]));
    document.body.append(form);
    await afterLitRenderSchedule();

    expect(storeState(form).data).toEqual({ firstName: 'Ada' });
  });

  it('keeps every value of a setData call sent after the definition', async () => {
    const form = createForm(formOf([firstName, lastName]));

    form.replaceDefinition(formOf([firstName]));
    form.setData({ firstName: 'Ada', lastName: 'Lovelace' });
    document.body.append(form);
    await afterLitRenderSchedule();

    expect(storeState(form).data).toEqual({ firstName: 'Ada', lastName: 'Lovelace' });
  });

  it('returns from getData the data of the last setData call that waits', () => {
    const form = createForm(formOf([firstName]), { firstName: 'Config' });

    form.setData({ firstName: 'Ada' });
    form.replaceDefinition(formOf([lastName]));
    form.setData({ firstName: 'Grace' });

    expect(form.getData()).toEqual({ firstName: 'Grace' });
  });

  it('gives a definition sent after a new config to the form of that config', async () => {
    const form = createForm(formOf([firstName]));
    document.body.append(form);
    await afterLitRenderSchedule();

    form.config = { formDef: formOf([firstName]), data: { firstName: 'New' } };
    form.replaceDefinition(formOf([firstName, lastName]));
    await afterLitRenderSchedule();

    expect(adaptersOf('lastName')).toHaveLength(1);
    expect(storeState(form).data).toEqual({ firstName: 'New' });
  });
});

describe.each([
  { loading: 'preloaded', widgetLoaders: preloadedLoaders },
  { loading: 'loaded on demand', widgetLoaders: lazyLoaders },
])('replaceDefinition on a form whose widgets are $loading', ({ widgetLoaders }) => {
  const mountForm = async (formDef: unknown, data: Record<string, unknown> = {}) => {
    const form = document.createElement('gui-core-form') as FormElement;
    form.validators = noopValidators;
    form.config = { formDef: formDef as StubConfig['formDef'], widgetLoaders, data };
    document.body.append(form);
    // A widget loaded on demand takes one more task to show.
    await afterLitRenderSchedule();
    await afterLitRenderSchedule();
    const replaceDefinition = async (next: unknown) => {
      form.replaceDefinition(next as StubConfig['formDef']);
      await afterLitRenderSchedule();
      await afterLitRenderSchedule();
    };
    return { form, replaceDefinition };
  };

  const inputElement = (uid: string) => document.getElementById(uid) as HTMLInputElement | null;

  it('keeps the element and the adapter of a widget that stays, and sends no second load event', async () => {
    const { replaceDefinition } = await mountForm(formOf([firstName]));
    const element = inputElement('firstName');
    const adapter = lastAdapter<InputAdapter<string>>('firstName');
    formEvents = recordFormEvents();

    await replaceDefinition(formOf([textInput('firstName', { label: 'Given name' }), lastName]));

    expect(inputElement('firstName')).toBe(element);
    expect(adaptersOf('firstName')).toEqual([adapter]);
    expect(adapter.templateData.label).toBe('Given name');
    expect(inputElement('lastName')).not.toBeNull();
    expect(formEvents.names).toEqual(['lastNameLoaded']);
  });

  it('gives a widget a new element when its path changes, and it sends load again', async () => {
    const { replaceDefinition } = await mountForm(formOf([firstName]));
    const element = inputElement('firstName');
    formEvents = recordFormEvents();

    await replaceDefinition(formOf([textInput('firstName', { path: 'givenName' })]));

    expect(inputElement('firstName')).not.toBe(element);
    expect(adaptersOf('firstName')).toHaveLength(2);
    expect(formEvents.names).toEqual(['firstNameLoaded']);
  });

  it('gives a widget a new element when its type changes', async () => {
    const { replaceDefinition } = await mountForm(formOf([firstName]));

    await replaceDefinition(
      formOf([{ uid: 'firstName', kind: 'action', type: 'button', label: 'Go' }]),
    );

    expect(document.querySelector('gui-stub-input')).toBeNull();
    expect(document.querySelector('gui-stub-button')).not.toBeNull();
  });

  it('removes from templateData a prop that the new definition removes', async () => {
    const { replaceDefinition } = await mountForm(
      formOf([textInput('firstName', { props: { placeholder: 'Ada' } })]),
    );
    const adapter = lastAdapter<InputAdapter<string>>('firstName');
    expect(adapter.templateData['placeholder']).toBe('Ada');

    await replaceDefinition(formOf([firstName]));

    expect(adapter.templateData).not.toHaveProperty('placeholder');
  });

  it('sends the event name of the new definition from a widget that stays', async () => {
    const { replaceDefinition } = await mountForm(formOf([firstName]));
    const adapter = lastAdapter<InputAdapter<string>>('firstName');

    await replaceDefinition(formOf([textInput('firstName', { on: { change: 'renamed' } })]));
    formEvents = recordFormEvents();
    adapter.onValueChanged('Ada');

    expect(formEvents.names).toEqual(['renamed']);
  });

  it('sends the click name of the new definition from a display that stays', async () => {
    const { replaceDefinition } = await mountForm(formOf([note]));
    const adapter = lastAdapter<DisplayAdapter>('note');

    await replaceDefinition(formOf([{ ...note, on: { click: 'noteOpened' } }]));
    formEvents = recordFormEvents();
    adapter.emitClick('detail');

    expect(formEvents.names).toEqual(['noteOpened']);
  });

  it('does not render a widget again whose values are the same', async () => {
    const { replaceDefinition } = await mountForm(formOf([firstName]));
    renderRecords.length = 0;

    await replaceDefinition(formOf([firstName, lastName]));

    expect(renderRecords.map((record) => record.uid)).not.toContain('firstName');
    expect(renderRecords.map((record) => record.uid)).toContain('lastName');
  });
});
