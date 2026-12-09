// @vitest-environment jsdom
import {
  type FormEvent,
  type FormInitConfig,
  preloadFormWidgets,
  type WithWidget,
} from '@golemui/core';
import { type App, type Component, createApp, h, nextTick, ref } from 'vue';
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import FormComponent from './FormComponent.vue';
import type { FormComponentHandle } from './FormComponent.types';
import { createFormComponent, type WidgetSetFormHandle } from './createFormComponent';
import {
  type DisplayComposableOutput,
  type InputComposableOutput,
  composableOutputs,
  lastComposableOutput,
  noopValidators,
  stubWidgetLoaders,
} from './ssr.fixture';

/**
 * `replaceDefinition` of the Vue forms: the order of the calls, and what a widget keeps. The
 * shared Cypress tests (`runReplaceDefinitionTests`) check the same in a browser with the
 * GolemUI widgets.
 *
 * Run: npx vitest run --config libs/vue/vite.config.ts src/lib/replace-definition.spec.ts
 */

type StubConfig = FormInitConfig<Component<WithWidget>>;
type WidgetJson = Record<string, unknown>;

// Preloaded in `beforeAll`: the widgets render in the first render.
const preloadedLoaders = stubWidgetLoaders as StubConfig['widgetLoaders'];
// The same components behind other loader functions, which nothing preloads: each widget loads
// its component after the mount.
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

let app: App | null = null;
let container: HTMLDivElement | null = null;
let formEvents: string[] = [];

// Ticks and tasks, a few times: a widget loaded on demand takes one task for each level of
// layouts.
const settle = async () => {
  for (let pass = 0; pass < 4; pass++) {
    await nextTick();
    await new Promise((resolve) => setTimeout(resolve));
  }
  await nextTick();
};

const mount = async (render: () => ReturnType<typeof h>) => {
  container = document.createElement('div');
  document.body.appendChild(container);
  app = createApp({ setup: () => render });
  app.mount(container);
  await settle();
};

const mountForm = async (
  formDef: StubConfig['formDef'],
  widgetLoaders: StubConfig['widgetLoaders'] = preloadedLoaders,
) => {
  const handle = ref<FormComponentHandle | null>(null);
  const config: StubConfig = { formDef, widgetLoaders };
  await mount(() =>
    h(FormComponent, {
      ref: handle,
      config,
      validators: noopValidators,
      'onForm-event': (event: FormEvent) => formEvents.push(event.name),
    }),
  );
  const form = handle.value;
  if (!form) {
    throw new Error('The form handle is not set');
  }
  return {
    form,
    replaceDefinition: async (next: StubConfig['formDef']) => {
      form.replaceDefinition(next);
      await settle();
    },
  };
};

/** The composable outputs of the components that the widgets with this uid set up. */
const setupsOf = (uid: string) =>
  new Set(composableOutputs.filter((record) => record.uid === uid).map((record) => record.output));

const inputElement = (uid: string) =>
  container?.querySelector<HTMLInputElement>(`input#${uid}`) ?? null;

beforeAll(async () => {
  await preloadFormWidgets({ widgetLoaders: preloadedLoaders });
});

afterEach(() => {
  app?.unmount();
  app = null;
  container?.remove();
  container = null;
  composableOutputs.length = 0;
  formEvents = [];
});

describe('replaceDefinition and the other calls of the handle', () => {
  it('removes a value that a definition sent after a setData call does not have', async () => {
    const { form } = await mountForm(formOf([firstName, lastName]));

    form.setData({ firstName: 'Ada', lastName: 'Lovelace' });
    form.replaceDefinition(formOf([firstName]));

    expect(form.getData()).toEqual({ firstName: 'Ada' });
  });

  it('keeps every value of a setData call sent after the definition', async () => {
    const { form } = await mountForm(formOf([firstName, lastName]));

    form.replaceDefinition(formOf([firstName]));
    form.setData({ firstName: 'Ada', lastName: 'Lovelace' });

    expect(form.getData()).toEqual({ firstName: 'Ada', lastName: 'Lovelace' });
  });

  it('is passed to the inner form by a form built by createFormComponent', async () => {
    const WidgetSetForm = createFormComponent({
      widgetLoaders: stubWidgetLoaders,
      validators: () => noopValidators,
    }) as unknown as Component;
    const handle = ref<WidgetSetFormHandle | null>(null);
    await mount(() =>
      h(WidgetSetForm, { ref: handle, config: { formDef: formOf([firstName]), data: {} } }),
    );

    handle.value?.replaceDefinition(formOf([firstName, lastName]));
    await settle();

    expect(inputElement('lastName')).not.toBeNull();
  });
});

describe.each([
  { loading: 'preloaded', widgetLoaders: preloadedLoaders },
  { loading: 'loaded on demand', widgetLoaders: lazyLoaders },
])('replaceDefinition on a form whose widgets are $loading', ({ widgetLoaders }) => {
  it('keeps the element and the component of a widget that stays, and sends no second load event', async () => {
    const { replaceDefinition } = await mountForm(formOf([firstName]), widgetLoaders);
    const element = inputElement('firstName');
    formEvents = [];

    await replaceDefinition(formOf([textInput('firstName', { label: 'Given name' }), lastName]));

    expect(element).not.toBeNull();
    expect(inputElement('firstName')).toBe(element);
    expect(setupsOf('firstName').size).toBe(1);
    expect(element?.dataset['label']).toBe('Given name');
    expect(inputElement('lastName')).not.toBeNull();
    expect(formEvents).toEqual(['lastNameLoaded']);
  });

  it('gives a widget a new element when its path changes, and it sends load again', async () => {
    const { replaceDefinition } = await mountForm(formOf([firstName]), widgetLoaders);
    const element = inputElement('firstName');
    formEvents = [];

    await replaceDefinition(formOf([textInput('firstName', { path: 'givenName' })]));

    expect(inputElement('firstName')).not.toBeNull();
    expect(inputElement('firstName')).not.toBe(element);
    expect(setupsOf('firstName').size).toBe(2);
    expect(formEvents).toEqual(['firstNameLoaded']);
  });

  it('gives a widget a new component when its type changes', async () => {
    const { replaceDefinition } = await mountForm(formOf([firstName]), widgetLoaders);

    await replaceDefinition(
      formOf([{ uid: 'firstName', kind: 'action', type: 'button', label: 'Go' }]),
    );

    expect(inputElement('firstName')).toBeNull();
    expect(container?.querySelector('button#firstName')).not.toBeNull();
  });

  it('removes from templateData a prop that the new definition removes', async () => {
    const { replaceDefinition } = await mountForm(
      formOf([textInput('firstName', { props: { placeholder: 'Ada' } })]),
      widgetLoaders,
    );
    const output = lastComposableOutput<InputComposableOutput<string>>('firstName');
    expect(output.templateData.value['placeholder']).toBe('Ada');

    await replaceDefinition(formOf([firstName]));

    expect(output.templateData.value).not.toHaveProperty('placeholder');
  });

  it('sends the event name of the new definition from a widget that stays', async () => {
    const { replaceDefinition } = await mountForm(formOf([firstName]), widgetLoaders);
    const output = lastComposableOutput<InputComposableOutput<string>>('firstName');

    await replaceDefinition(formOf([textInput('firstName', { on: { change: 'renamed' } })]));
    formEvents = [];
    output.onValueChanged('Ada');

    expect(formEvents).toEqual(['renamed']);
  });

  it('sends the click name of the new definition from a display that stays', async () => {
    const { replaceDefinition } = await mountForm(formOf([note]), widgetLoaders);
    const output = lastComposableOutput<DisplayComposableOutput>('note');

    await replaceDefinition(formOf([{ ...note, on: { click: 'noteOpened' } }]));
    formEvents = [];
    output.onClick();
    output.emitClick('detail');

    expect(formEvents).toEqual(['noteOpened', 'noteOpened']);
  });

  it('sets up a display that stays one time, so its click functions stay the same functions', async () => {
    const { replaceDefinition } = await mountForm(formOf([note]), widgetLoaders);
    const output = lastComposableOutput<DisplayComposableOutput>('note');

    await replaceDefinition(formOf([{ ...note, on: { click: 'noteOpened' } }]));
    const after = lastComposableOutput<DisplayComposableOutput>('note');

    expect(setupsOf('note').size).toBe(1);
    expect(output.onClick).toBeTypeOf('function');
    expect(output.emitClick).toBeTypeOf('function');
    expect(after.onClick).toBe(output.onClick);
    expect(after.emitClick).toBe(output.emitClick);
  });

  it('sends no click from a display that the new definition removed', async () => {
    const { replaceDefinition } = await mountForm(formOf([firstName, note]), widgetLoaders);
    const output = lastComposableOutput<DisplayComposableOutput>('note');
    formEvents = [];
    output.emitClick('before');
    expect(formEvents).toEqual(['noteClicked']);

    await replaceDefinition(formOf([firstName]));
    formEvents = [];
    output.emitClick('after');
    output.onClick();

    expect(formEvents).toEqual([]);
  });

  it('does not render a widget again whose values are the same', async () => {
    const { replaceDefinition } = await mountForm(formOf([firstName]), widgetLoaders);
    composableOutputs.length = 0;

    await replaceDefinition(formOf([firstName, lastName]));

    const rendered = composableOutputs.map((record) => record.uid);
    expect(rendered).not.toContain('firstName');
    expect(rendered).toContain('lastName');
  });
});
