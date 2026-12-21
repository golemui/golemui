// @vitest-environment jsdom
import {
  type Action,
  type DisplayWidget,
  FormContext,
  type FormHealth,
  type FormInitConfig,
  type InputWidget,
  type LayoutWidget,
  type Middleware,
  type State,
  type WithWidget,
  preloadFormWidgets,
} from '@golemui/core';
import {
  act,
  type ComponentType,
  createRef,
  type ReactElement,
  type RefObject,
  StrictMode,
  useEffect,
  useLayoutEffect,
  useRef,
} from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { FormComponent, type FormComponentHandle } from './FormComponent';
import WidgetRenderer from './WidgetRenderer';
import { useDisplayWidget } from './hooks/useDisplayWidget';
import { useInputWidget } from './hooks/useInputWidget';
import { useLayoutWidget } from './hooks/useLayoutWidget';
import {
  type ActionHookOutput,
  type DisplayHookOutput,
  type InputHookOutput,
  type LayoutHookOutput,
  hookOutputs,
  lastHookOutput,
  noopValidators,
  storeRecorder,
  stubWidgetLoaders,
} from './ssr.fixture';

/**
 * Checks `replaceDefinition` of the form handle, with a real store and stub widgets: which
 * widgets render again, which components are built again, and what the widget hooks return for
 * the new definition.
 *
 * Run: npx vitest run --config libs/react/vite.config.ts src/lib/replace-definition.spec.tsx
 */

type StubComponent = ComponentType<WithWidget>;

/**
 * A text input that the specs type into. It records each committed render in `hookOutputs`, as
 * the widgets of the fixture do.
 */
function TypedTextInput(widgetInstance: WithWidget) {
  const widget = widgetInstance.widget as InputWidget<string, string>;
  const output = useInputWidget<string, Record<string, any>>(widget);
  useLayoutEffect(() => {
    hookOutputs.push({ uid: output.uid, widget: widgetInstance.widget, output });
  });
  const { uid, templateData, onValueChanged } = output;
  return (
    <input
      type="text"
      id={uid}
      data-label={templateData.label as string}
      value={templateData.value ?? ''}
      onChange={(event) => onValueChanged(event.target.value)}
    />
  );
}

function StubNumberInput(widgetInstance: WithWidget) {
  const widget = widgetInstance.widget as InputWidget<string, string>;
  const { uid } = useInputWidget<string, Record<string, any>>(widget);
  return <input type="number" id={uid} readOnly />;
}

function StubSelect(widgetInstance: WithWidget) {
  const widget = widgetInstance.widget as InputWidget<string, string>;
  const { uid } = useInputWidget<string, Record<string, any>>(widget);
  return <select id={uid} />;
}

/** The renders of a widget of type `throwing` with `mode: 'broken'`. Each of them throws. */
let brokenRenders = 0;

/** Throws while its prop `mode` is `broken`, and renders the mode otherwise. */
function StubThrowingWidget(widgetInstance: WithWidget) {
  const { uid, templateData } = useDisplayWidget<{ mode?: string }>(
    widgetInstance.widget as DisplayWidget<string>,
  );
  if (templateData.mode === 'broken') {
    brokenRenders += 1;
    throw new Error(`${uid} is broken`);
  }
  return <span id={uid}>{templateData.mode}</span>;
}

/** Renders its first child with no key, as a layout with fixed places, such as a sidebar. */
function StubSlot(widgetInstance: WithWidget) {
  const { uid, templateData } = useLayoutWidget<Record<string, any>>(
    widgetInstance.widget as LayoutWidget<string>,
  );
  return (
    <div id={uid}>
      {templateData.children[0] ? <WidgetRenderer widget={templateData.children[0]} /> : null}
    </div>
  );
}

// The text input of the fixture is read-only, so these specs define their own.
const widgetLoaders = {
  ...stubWidgetLoaders,
  textinput: async (): Promise<StubComponent> => TypedTextInput,
  // A second type with the same component, as a loader of a host can give.
  secondtextinput: async (): Promise<StubComponent> => TypedTextInput,
  secondbutton: stubWidgetLoaders.button,
  // Its own loader function, so a spec can change what the preload of this type gives.
  lateinput: async (): Promise<StubComponent> => TypedTextInput,
  number: async (): Promise<StubComponent> => StubNumberInput,
  throwing: async (): Promise<StubComponent> => StubThrowingWidget,
  slot: async (): Promise<StubComponent> => StubSlot,
  alert: stubWidgetLoaders.text,
};

type WidgetJson = Record<string, unknown>;

const textInput = (uid: string, label: string, extra: WidgetJson = {}): WidgetJson => ({
  uid,
  kind: 'input',
  type: 'textinput',
  path: uid,
  label,
  ...extra,
});

const definition = (children: WidgetJson[], extra: WidgetJson = {}) => ({
  ...extra,
  form: { uid: 'root', kind: 'layout', type: 'flex', children },
});

const firstName = textInput('firstName', 'First name');
const lastName = textInput('lastName', 'Last name');
const email = textInput('email', 'Email');

/** Its text fails while `price` is not a number. */
const totalAlert: WidgetJson = {
  uid: 'total',
  kind: 'display',
  type: 'alert',
  props: { text: 'Total: {{ $form.price.toFixed(2) }}' },
};

/** The input of its row has a path outside the row, so each derive fails while it has a row. */
const brokenRepeater: WidgetJson = {
  uid: 'broken',
  kind: 'input',
  type: 'repeater',
  path: 'broken',
  props: {
    template: {
      uid: 'brokenRow',
      kind: 'layout',
      type: 'flex',
      children: [{ uid: 'brokenName', kind: 'input', type: 'textinput', path: 'other.items.name' }],
    },
  },
};

const BROKEN_ROW_MESSAGE =
  '[11] Path "other.items.name" is not inside the repeater row "broken.items".';

const buildConfig = (extra: Partial<FormInitConfig<StubComponent>> = {}) =>
  ({
    formDef: definition([firstName, lastName]),
    widgetLoaders,
    data: {},
    ...extra,
  }) as FormInitConfig<StubComponent>;

const HOST_ERROR_MESSAGE = 'The server is down';

/** An error with a code of the host. The form keeps it until the host clears it. */
const hostError: FormHealth = { status: 'errored', code: 10_001, message: HOST_ERROR_MESSAGE };

let root: Root | null = null;
let container: HTMLDivElement | null = null;

const render = async (element: ReactElement) => {
  container = document.createElement('div');
  document.body.appendChild(container);
  const createdRoot = createRoot(container);
  root = createdRoot;
  await act(async () => createdRoot.render(element));
};

const renderAgain = (element: ReactElement) => act(async () => root?.render(element));

const byId = (id: string) => document.getElementById(id) as HTMLInputElement | null;

const requireInput = (id: string): HTMLInputElement => {
  const input = byId(id);
  if (input === null) {
    throw new Error(`No element with the id "${id}"`);
  }
  return input;
};

/** React reads a controlled input through the native value setter and the `input` event. */
const typeInto = (input: HTMLInputElement, text: string) => {
  const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
  return act(async () => {
    setValue?.call(input, text);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
};

type FormRef = RefObject<FormComponentHandle | null>;

const requireHandle = (formRef: FormRef): FormComponentHandle => {
  if (!formRef.current) {
    throw new Error('The form handle is not set');
  }
  return formRef.current;
};

const mountForm = async (
  config: FormInitConfig<StubComponent> = buildConfig(),
  callbacks: {
    formHealth?: (health: FormHealth) => void;
    formEvent?: (event: { name: string }) => void;
  } = {},
): Promise<FormRef> => {
  const formRef = createRef<FormComponentHandle>();
  await render(
    <FormComponent
      ref={formRef}
      config={config}
      validators={noopValidators}
      formHealth={callbacks.formHealth}
      formEvent={callbacks.formEvent}
    />,
  );
  return formRef;
};

const replace = (formRef: FormRef, formDef: FormInitConfig['formDef']) =>
  act(async () => requireHandle(formRef).replaceDefinition(formDef));

/** @returns The number of committed renders of the widget with that uid. */
const rendersOf = (uid: string) => hookOutputs.filter((record) => record.uid === uid).length;

const actionTypes = (actions: Action[]) => actions.map((action) => action.type);

/**
 * Keeps the `getState` of the store that a config creates, so a spec can read the state.
 *
 * @returns The middleware for the config, and the function that reads the state of the store.
 */
const stateReader = () => {
  let readState: (() => State) | undefined;
  const middleware: Middleware<State, Action> = (api) => {
    readState = api.getState;
    return (next) => (action) => next(action);
  };
  const getState = (): State => {
    if (readState === undefined) {
      throw new Error('The config created no store');
    }
    return readState();
  };
  return { middleware, getState };
};

/** A widget loader whose promise the spec resolves or rejects. */
const deferredLoader = () => {
  const loader = {
    resolve: (_component: StubComponent) => undefined as void,
    reject: (_error: Error) => undefined as void,
    load: () =>
      new Promise<StubComponent>((resolve, reject) => {
        loader.resolve = resolve;
        loader.reject = reject;
      }),
  };
  return loader;
};

beforeAll(async () => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  // Preloaded widgets render in the same commit, so a spec reads the DOM right after `act`.
  await preloadFormWidgets({ widgetLoaders });
});

beforeEach(() => {
  brokenRenders = 0;
});

afterEach(async () => {
  vi.restoreAllMocks();
  if (root) {
    const mountedRoot = root;
    await act(async () => mountedRoot.unmount());
  }
  root = null;
  container?.remove();
  container = null;
  hookOutputs.length = 0;
});

describe('FormComponentHandle.replaceDefinition', () => {
  it('keeps the DOM node, the focus, the caret and the typed value of an unchanged input, and renders the added input', async () => {
    const formRef = await mountForm();
    const input = requireInput('firstName');
    await typeInto(input, 'Ada');
    await act(async () => {
      input.focus();
      input.setSelectionRange(1, 1);
    });

    await replace(formRef, definition([firstName, lastName, email]));

    expect(requireInput('firstName')).toBe(input);
    expect(input.isConnected).toBe(true);
    expect(document.activeElement).toBe(input);
    expect(input.selectionStart).toBe(1);
    expect(input.value).toBe('Ada');
    expect(byId('email')).not.toBeNull();
  });

  it('applies a changed label to the same DOM node', async () => {
    const formRef = await mountForm();
    const input = requireInput('lastName');

    await replace(formRef, definition([firstName, textInput('lastName', 'Family name')]));

    expect(requireInput('lastName')).toBe(input);
    expect(input.dataset['label']).toBe('Family name');
  });

  it('renders the changed input again, and not the input that stays the same', async () => {
    const formRef = await mountForm();
    const firstNameRenders = rendersOf('firstName');
    const lastNameRenders = rendersOf('lastName');

    await replace(formRef, definition([firstName, textInput('lastName', 'Family name')]));

    expect(rendersOf('firstName')).toBe(firstNameRenders);
    expect(rendersOf('lastName')).toBe(lastNameRenders + 1);
  });

  it('renders the component of the new type when a uid changes its type, and removes a removed input', async () => {
    const formRef = await mountForm();
    const input = requireInput('firstName');

    await replace(formRef, definition([{ ...firstName, type: 'number' }]));

    const numberInput = requireInput('firstName');
    expect(numberInput).not.toBe(input);
    expect(numberInput.type).toBe('number');
    expect(byId('lastName')).toBeNull();
  });

  it('sends the load event of a widget again when the widget gets another type', async () => {
    const eventNames: string[] = [];
    const loaded = { ...firstName, on: { load: 'firstNameLoaded' } };
    const formRef = await mountForm(buildConfig({ formDef: definition([loaded]) }), {
      formEvent: (event) => eventNames.push(event.name),
    });
    expect(eventNames).toEqual(['firstNameLoaded']);

    await replace(formRef, definition([{ ...loaded, type: 'number' }]));

    expect(eventNames).toEqual(['firstNameLoaded', 'firstNameLoaded']);
  });

  it('reports an errored health for a definition that cannot be decoded, and the next definition recovers the same form', async () => {
    // The form logs each errored health.
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const healths: FormHealth[] = [];
    const formRef = await mountForm(buildConfig(), {
      formHealth: (health) => healths.push(health),
    });
    await typeInto(requireInput('firstName'), 'Ada');

    await replace(formRef, '{ not json');

    expect(healths.at(-1)).toMatchObject({ status: 'errored', code: 20 });
    expect(requireInput('firstName').value).toBe('Ada');

    await replace(formRef, definition([firstName]));

    expect(healths.at(-1)).toEqual({ status: 'ok' });
    expect(requireInput('firstName').value).toBe('Ada');
    expect(byId('lastName')).toBeNull();
  });

  it('keeps the form element and the focus through an error and a recovery in the default health boundary', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const formRef = await mountForm();
    const input = requireInput('firstName');
    const form = container?.querySelector('form');
    await act(async () => input.focus());

    await replace(formRef, '{ not json');

    expect(container?.querySelector('.gui-form-health-error')).not.toBeNull();
    expect(container?.querySelector('form')).toBe(form);
    expect(document.activeElement).toBe(input);

    await replace(formRef, definition([firstName, lastName, email]));

    expect(container?.querySelector('.gui-form-health-error')).toBeNull();
    expect(container?.querySelector('form')).toBe(form);
    expect(document.activeElement).toBe(input);
    expect(byId('email')).not.toBeNull();
  });

  it('still starts a new form for a new config object', async () => {
    const formRef = await mountForm();
    await typeInto(requireInput('firstName'), 'Ada');
    await replace(formRef, definition([firstName, lastName, email]));

    await renderAgain(
      <FormComponent ref={formRef} config={buildConfig()} validators={noopValidators} />,
    );

    expect(byId('email')).toBeNull();
    expect(requireInput('firstName').value).toBe('');
  });

  it('returns the data without the value of a removed input', async () => {
    const formRef = await mountForm(buildConfig({ data: { firstName: 'Ada', lastName: 'Byron' } }));

    await replace(formRef, definition([firstName]));

    expect(requireHandle(formRef).getData()).toEqual({ firstName: 'Ada' });
  });

  it('keeps an issue that an input reported itself while the input stays, and removes it when its path gets an input with another uid', async () => {
    const formRef = await mountForm();
    const { injectValidationIssues } = lastHookOutput<InputHookOutput<string>>('firstName');
    await act(async () => injectValidationIssues(['Not a name']));

    await replace(formRef, definition([textInput('firstName', 'Given name'), lastName]));

    expect(lastHookOutput<InputHookOutput<string>>('firstName').templateData.errors).toEqual([
      'Not a name',
    ]);

    await replace(
      formRef,
      definition([textInput('givenName', 'Given name', { path: 'firstName' }), lastName]),
    );

    expect(lastHookOutput<InputHookOutput<string>>('givenName').templateData.errors).toEqual([]);
  });

  it('shows a new definition with an expression error in one widget at once, with the fallback in the place of that widget', async () => {
    // The form writes the error of the widget to the console.
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const healths: FormHealth[] = [];
    const store = stateReader();
    const formRef = await mountForm(
      buildConfig({ formDef: definition([firstName]), data: {}, middlewares: [store.middleware] }),
      { formHealth: (health) => healths.push(health) },
    );

    await replace(formRef, definition([firstName, totalAlert]));

    expect(healths).toEqual([{ status: 'ok' }]);
    expect(byId('firstName')).not.toBeNull();
    const fallback = container?.querySelector('.gui-widget-error');
    expect(fallback?.textContent).toContain('alert[total]');
    expect(fallback?.textContent).toContain('[40] Failed to evaluate');
    expect(byId('total')).toBeNull();
    expect(store.getState().instances.errors).toEqual({
      total: expect.objectContaining({ code: 40, hasGoodUpdate: false }),
    });
  });

  it('removes the fallback when the error is gone, for a widget that a layout renders with no key in the place of another widget', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const slot = (child: WidgetJson) => ({
      uid: 'slot',
      kind: 'layout',
      type: 'slot',
      children: [child],
    });
    const formRef = await mountForm(buildConfig({ formDef: definition([slot(firstName)]) }));
    await replace(formRef, definition([slot(totalAlert)]));
    expect(container?.querySelector('.gui-widget-error')?.textContent).toContain('alert[total]');

    await act(async () => requireHandle(formRef).setData({ price: 2 }));

    expect(container?.querySelector('.gui-widget-error')).toBeNull();
    expect(byId('total')?.textContent).toBe('Total: 2.00');
  });
});

describe('a definition that waits', () => {
  it('keeps the widgets of before while an error of the host is set, and shows the new definition when the host clears it', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const formRef = await mountForm();
    await typeInto(requireInput('firstName'), 'Ada');
    await act(async () => requireHandle(formRef).setHealth(hostError));

    await replace(formRef, definition([firstName, email]));

    expect(byId('lastName')).not.toBeNull();
    expect(byId('email')).toBeNull();
    expect(container?.querySelector('.gui-form-health-error')?.textContent).toContain(
      HOST_ERROR_MESSAGE,
    );

    await act(async () => requireHandle(formRef).setHealth({ status: 'ok' }));

    expect(byId('lastName')).toBeNull();
    expect(byId('email')).not.toBeNull();
    expect(requireInput('firstName').value).toBe('Ada');
    expect(container?.querySelector('.gui-form-health-error')).toBeNull();
  });

  it('keeps the widgets of before while a repeater row of the new definition cannot be built, and shows the new definition when setData removes the row', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const healths: FormHealth[] = [];
    const formRef = await mountForm(buildConfig({ data: { broken: [{}] } }), {
      formHealth: (health) => healths.push(health),
    });

    await replace(formRef, definition([firstName, brokenRepeater]));

    expect(healths.at(-1)).toEqual({ status: 'errored', code: 11, message: BROKEN_ROW_MESSAGE });
    expect(byId('lastName')).not.toBeNull();
    expect(byId('broken')).toBeNull();

    await act(async () => requireHandle(formRef).setData({ broken: [] }));

    expect(healths.at(-1)).toEqual({ status: 'ok' });
    expect(byId('lastName')).toBeNull();
    expect(byId('broken')?.childElementCount).toBe(0);
  });

  describe('the order of a definition and the data of setData', () => {
    const record = { firstName: 'Ada', lastName: 'Byron' };

    /**
     * Sends a definition without `lastName` and a record with a value for it.
     *
     * @param order - Which of the two calls comes first.
     * @param waits - With `true`, an error of the host stops the definition until both calls are
     *   done.
     * @returns The data of the form after it shows the new definition.
     */
    const dataAfter = async (order: 'definition first' | 'data first', waits: boolean) => {
      vi.spyOn(console, 'error').mockImplementation(() => undefined);
      const formRef = await mountForm();
      const handle = requireHandle(formRef);
      if (waits) {
        await act(async () => handle.setHealth(hostError));
      }
      const sendDefinition = () => replace(formRef, definition([firstName]));
      const sendData = () => act(async () => handle.setData(record));
      if (order === 'definition first') {
        await sendDefinition();
        await sendData();
      } else {
        await sendData();
        await sendDefinition();
      }
      if (waits) {
        await act(async () => handle.setHealth({ status: 'ok' }));
      }
      expect(byId('lastName')).toBeNull();
      return handle.getData();
    };

    it.each([{ waits: true }, { waits: false }])(
      'keeps the value of a removed input that setData sets after the definition (the definition waits: $waits)',
      async ({ waits }) => {
        expect(await dataAfter('definition first', waits)).toEqual(record);
      },
    );

    it.each([{ waits: true }, { waits: false }])(
      'removes the value of a removed input that setData set before the definition (the definition waits: $waits)',
      async ({ waits }) => {
        expect(await dataAfter('data first', waits)).toEqual({ firstName: 'Ada' });
      },
    );
  });
});

describe('a widget type that loads after a new definition', () => {
  it('never renders the loaded component of the old type with the widget of the new type', async () => {
    const selectLoader = deferredLoader();
    // New loader functions, so no preload has their components and both types load in an effect.
    const formRef = await mountForm(
      buildConfig({
        formDef: definition([{ ...firstName, type: 'asynctext' }]),
        widgetLoaders: {
          ...widgetLoaders,
          asynctext: async () => TypedTextInput,
          asyncselect: selectLoader.load,
        },
      }),
    );
    expect(requireInput('firstName').tagName).toBe('INPUT');

    await replace(formRef, definition([{ ...firstName, type: 'asyncselect' }]));

    expect(byId('firstName')).toBeNull();

    await act(async () => selectLoader.resolve(StubSelect));

    expect(requireInput('firstName').tagName).toBe('SELECT');
  });

  it('keeps the component of the new type when the load of the old type ends later', async () => {
    const textLoader = deferredLoader();
    const formRef = await mountForm(
      buildConfig({
        formDef: definition([{ ...firstName, type: 'slowtext' }]),
        widgetLoaders: {
          ...widgetLoaders,
          slowtext: textLoader.load,
          asyncselect: async () => StubSelect,
        },
      }),
    );
    await replace(formRef, definition([{ ...firstName, type: 'asyncselect' }]));
    expect(requireInput('firstName').tagName).toBe('SELECT');

    await act(async () => textLoader.resolve(TypedTextInput));

    expect(requireInput('firstName').tagName).toBe('SELECT');
  });

  it('reports no error for a failed load of the old type after a type change', async () => {
    const textLoader = deferredLoader();
    const healths: FormHealth[] = [];
    const formRef = await mountForm(
      buildConfig({
        formDef: definition([{ ...firstName, type: 'slowtext' }]),
        widgetLoaders: { ...widgetLoaders, slowtext: textLoader.load },
      }),
      { formHealth: (health) => healths.push(health) },
    );
    // The component of the type `number` is preloaded.
    await replace(formRef, definition([{ ...firstName, type: 'number' }]));
    expect(requireInput('firstName').type).toBe('number');

    await act(async () => textLoader.reject(new Error('The module did not load')));

    expect(healths.filter((health) => health.status === 'errored')).toEqual([]);
    expect(requireInput('firstName').type).toBe('number');
  });

  it('reports no error for a failed load of a widget that the new definition removed', async () => {
    const textLoader = deferredLoader();
    const healths: FormHealth[] = [];
    const formRef = await mountForm(
      buildConfig({
        formDef: definition([firstName, textInput('nickname', 'Nickname', { type: 'slowtext' })]),
        widgetLoaders: { ...widgetLoaders, slowtext: textLoader.load },
      }),
      { formHealth: (health) => healths.push(health) },
    );

    await replace(formRef, definition([firstName]));
    await act(async () => textLoader.reject(new Error('The module did not load')));

    expect(healths.filter((health) => health.status === 'errored')).toEqual([]);
    expect(container?.querySelector('.gui-form-health-error')).toBeNull();
  });

  it('reports no error for a failed load of a widget that a condition hid before the load failed', async () => {
    const textLoader = deferredLoader();
    const healths: FormHealth[] = [];
    const nickname = textInput('nickname', 'Nickname', {
      type: 'slowtext',
      exclude: { when: '$form.hideNickname === true' },
    });
    const formRef = await mountForm(
      buildConfig({
        formDef: definition([firstName, nickname]),
        widgetLoaders: { ...widgetLoaders, slowtext: textLoader.load },
      }),
      { formHealth: (health) => healths.push(health) },
    );

    await act(async () => requireHandle(formRef).setData({ hideNickname: true }));
    await act(async () => textLoader.reject(new Error('The module did not load')));

    expect(healths.filter((health) => health.status === 'errored')).toEqual([]);
  });

  it('reports the failed load of the type that the widget has now', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const selectLoader = deferredLoader();
    const healths: FormHealth[] = [];
    const formRef = await mountForm(
      buildConfig({ widgetLoaders: { ...widgetLoaders, slowselect: selectLoader.load } }),
      { formHealth: (health) => healths.push(health) },
    );

    await replace(formRef, definition([{ ...firstName, type: 'slowselect' }]));
    await act(async () => selectLoader.reject(new Error('The module did not load')));

    expect(healths.at(-1)).toEqual({
      status: 'errored',
      message: '[30] Widget "slowselect" could not be loaded',
      code: 30,
    });
  });

  it('renders the component once when the widget gets its type back before the load of the other type ends', async () => {
    const selectLoader = deferredLoader();
    const formRef = await mountForm(
      buildConfig({
        formDef: definition([{ ...firstName, type: 'asynctext' }]),
        widgetLoaders: {
          ...widgetLoaders,
          asynctext: async () => TypedTextInput,
          asyncselect: selectLoader.load,
        },
      }),
    );
    await replace(formRef, definition([{ ...firstName, type: 'asyncselect' }]));
    const rendersBefore = rendersOf('firstName');

    await replace(formRef, definition([{ ...firstName, type: 'asynctext' }]));

    expect(requireInput('firstName').tagName).toBe('INPUT');
    expect(rendersOf('firstName')).toBe(rendersBefore + 1);
  });

  it('loads a failed type again when the health changes to ok, and not again when a new definition changes the widget and keeps its type', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const loads: ReturnType<typeof deferredLoader>[] = [];
    const startLoad = () => {
      const load = deferredLoader();
      loads.push(load);
      return load.load();
    };
    const formRef = await mountForm(
      buildConfig({
        formDef: definition([{ ...firstName, type: 'failingtext' }]),
        widgetLoaders: { ...widgetLoaders, failingtext: startLoad },
      }),
    );
    await act(async () => loads[0].reject(new Error('The module did not load')));
    await act(async () => requireHandle(formRef).setHealth({ status: 'ok' }));
    // The change of the health to ok loads the failed type again one time.
    expect(loads).toHaveLength(2);

    await replace(
      formRef,
      definition([{ ...firstName, type: 'failingtext', label: 'Given name' }]),
    );

    expect(loads).toHaveLength(2);
  });
});

describe('a widget type whose load failed', () => {
  /** A loader that starts a new deferred load for each call. */
  const recordedLoader = () => {
    const loads: ReturnType<typeof deferredLoader>[] = [];
    const load = () => {
      const deferred = deferredLoader();
      loads.push(deferred);
      return deferred.load();
    };
    return { loads, load };
  };

  const mountWithLoader = (load: () => Promise<StubComponent>, healths: FormHealth[]) =>
    mountForm(
      buildConfig({
        formDef: definition([firstName, { ...lastName, type: 'failingtext' }]),
        widgetLoaders: { ...widgetLoaders, failingtext: load },
      }),
      { formHealth: (health) => healths.push(health) },
    );

  const COULD_NOT_BE_LOADED: FormHealth = {
    status: 'errored',
    message: '[30] Widget "failingtext" could not be loaded',
    code: 30,
  };

  it('loads the type again when the health changes to ok, and shows the widget when that load works', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const loader = recordedLoader();
    const healths: FormHealth[] = [];
    const formRef = await mountWithLoader(loader.load, healths);
    await act(async () => loader.loads[0].reject(new Error('The module did not load')));
    expect(healths.at(-1)).toEqual(COULD_NOT_BE_LOADED);
    expect(byId('lastName')).toBeNull();

    await act(async () => requireHandle(formRef).setHealth({ status: 'ok' }));
    await act(async () => loader.loads[1].resolve(TypedTextInput));

    expect(byId('lastName')).not.toBeNull();
    expect(healths.at(-1)).toEqual({ status: 'ok' });
    expect(loader.loads).toHaveLength(2);
  });

  it('sets the code 30 again when the load after the change to ok fails too, and loads one time for that change', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const loader = recordedLoader();
    const healths: FormHealth[] = [];
    const formRef = await mountWithLoader(loader.load, healths);
    await act(async () => loader.loads[0].reject(new Error('The module did not load')));

    await act(async () => requireHandle(formRef).setHealth({ status: 'ok' }));
    await act(async () => loader.loads[1].reject(new Error('The module did not load')));

    expect(healths.slice(-3)).toEqual([COULD_NOT_BE_LOADED, { status: 'ok' }, COULD_NOT_BE_LOADED]);
    expect(byId('lastName')).toBeNull();
    expect(loader.loads).toHaveLength(2);
  });

  it('does not load the type again after the form unmounts, when the load after a change to ok failed before the unmount', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const loader = recordedLoader();
    const formRef = await mountWithLoader(loader.load, []);
    const handle = requireHandle(formRef);
    await act(async () => loader.loads[0].reject(new Error('The module did not load')));
    await act(async () => handle.setHealth({ status: 'ok' }));
    await act(async () => loader.loads[1].reject(new Error('The module did not load')));

    await act(async () => root?.unmount());
    await act(async () => handle.setHealth({ status: 'ok' }));

    expect(loader.loads).toHaveLength(2);
  });

  it('does not load the type again when the health changes to ok after the form unmounts', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const loader = recordedLoader();
    const formRef = await mountWithLoader(loader.load, []);
    await act(async () => loader.loads[0].reject(new Error('The module did not load')));
    const handle = requireHandle(formRef);

    await act(async () => root?.unmount());
    await act(async () => handle.setHealth({ status: 'ok' }));

    expect(loader.loads).toHaveLength(1);
  });

  it('does not load the type again for an ok that the host sets inside its formHealth call of the failed load, and loads it at the next change to ok', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const loader = recordedLoader();
    const healths: FormHealth[] = [];
    let handle: FormComponentHandle | null = null;
    let hasClearedFailedLoad = false;
    const formRef = await mountForm(
      buildConfig({
        formDef: definition([firstName, { ...lastName, type: 'failingtext' }]),
        widgetLoaders: { ...widgetLoaders, failingtext: loader.load },
      }),
      {
        formHealth: (health) => {
          healths.push(health);
          if (health.status === 'errored' && health.code === 30 && !hasClearedFailedLoad) {
            hasClearedFailedLoad = true;
            handle?.setHealth({ status: 'ok' });
          }
        },
      },
    );
    handle = requireHandle(formRef);

    await act(async () => loader.loads[0].reject(new Error('The module did not load')));

    expect(healths.slice(-2)).toEqual([COULD_NOT_BE_LOADED, { status: 'ok' }]);
    expect(loader.loads).toHaveLength(1);

    await act(async () => requireHandle(formRef).setHealth(hostError));
    await act(async () => requireHandle(formRef).setHealth({ status: 'ok' }));

    expect(loader.loads).toHaveLength(2);
  });
});

describe('a widget that threw', () => {
  const banner = (mode: string) => ({
    uid: 'banner',
    kind: 'display',
    type: 'throwing',
    props: { mode },
  });

  it('renders the widget again when a new definition corrects it', async () => {
    // React and the error boundary log the thrown error.
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const formRef = await mountForm(
      buildConfig({ formDef: definition([firstName, banner('broken')]) }),
    );
    expect(byId('banner')).toBeNull();
    expect(container?.textContent).toContain('banner is broken');

    await replace(formRef, definition([firstName, banner('fixed')]));

    expect(byId('banner')?.textContent).toBe('fixed');
    expect(container?.textContent).not.toContain('banner is broken');
  });

  it('keeps the error of the widget when a new definition changes only another widget', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const formRef = await mountForm(
      buildConfig({ formDef: definition([firstName, banner('broken')]) }),
    );
    const rendersAfterMount = brokenRenders;

    await replace(formRef, definition([textInput('firstName', 'Given name'), banner('broken')]));

    expect(brokenRenders).toBe(rendersAfterMount);
    expect(container?.textContent).toContain('banner is broken');
  });

  it('renders the fallback of a widget that throws after a new definition, and keeps the DOM node of its sibling', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const formRef = await mountForm(
      buildConfig({ formDef: definition([firstName, banner('fixed')]) }),
    );
    const input = requireInput('firstName');
    expect(byId('banner')?.textContent).toBe('fixed');

    await replace(formRef, definition([firstName, banner('broken')]));

    expect(byId('banner')).toBeNull();
    expect(container?.textContent).toContain('banner is broken');
    // The error stays in the boundary of the widget, so the form is not built again.
    expect(requireInput('firstName')).toBe(input);
  });

  it('does not render a repeater row that threw again when only the repeater data changes, and renders it when a new template corrects it', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    // The row layout itself throws, so the repeater gives its row widget to the renderer.
    const tags = (mode: string) => ({
      uid: 'tags',
      kind: 'input',
      type: 'repeater',
      path: 'tags',
      props: {
        template: {
          uid: 'tag',
          kind: 'layout',
          type: 'throwing',
          props: { mode },
          children: [{ uid: 'tagName', kind: 'input', type: 'textinput', path: 'tags.items.name' }],
        },
      },
    });
    const formRef = await mountForm(
      buildConfig({ formDef: definition([tags('broken')]), data: { tags: [{ name: 'a' }] } }),
    );
    expect(container?.textContent).toContain('tag[0] is broken');
    const rendersAfterMount = brokenRenders;

    await act(async () => requireHandle(formRef).setData({ tags: [{ name: 'b' }] }));

    expect(brokenRenders).toBe(rendersAfterMount);

    await replace(formRef, definition([tags('fixed')]));

    expect(byId('tag[0]')?.textContent).toBe('fixed');
  });
});

describe('a call before the form of a new config has started', () => {
  type HostProps = {
    config: FormInitConfig<StubComponent>;
    formHealth?: (health: FormHealth) => void;
    formEvent?: (event: { name: string }) => void;
    /** Runs in the effect of the host that follows the first render and each new config. */
    onNewConfig?: (form: FormComponentHandle) => void;
  };

  /** A host that calls the form handle from an effect, right after it passed a new config. */
  function Host({ config, formHealth, formEvent, onNewConfig }: HostProps) {
    const formRef = useRef<FormComponentHandle>(null);
    useEffect(() => {
      if (formRef.current) {
        onNewConfig?.(formRef.current);
      }
      // The effect runs at the first mount and for each new config, like the effect of such a host.
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [config]);
    return (
      <FormComponent
        ref={formRef}
        config={config}
        validators={noopValidators}
        formHealth={formHealth}
        formEvent={formEvent}
      />
    );
  }

  const nextDefinition = definition([firstName, lastName, email]);

  const withLoadEvent = (widget: WidgetJson, eventName: string): WidgetJson => ({
    ...widget,
    on: { load: eventName },
  });

  /** The definition of each config of the load event specs. */
  const configDefinition = definition([
    withLoadEvent(firstName, 'firstNameOfConfigLoaded'),
    withLoadEvent(lastName, 'lastNameLoaded'),
  ]);

  /** It keeps `firstName` with another event name, removes `lastName` and adds `email`. */
  const definitionOfHost = definition([
    withLoadEvent(firstName, 'firstNameOfHostLoaded'),
    withLoadEvent(email, 'emailLoaded'),
  ]);

  type NewConfigOptions = {
    /** Puts the host into another element, for example `StrictMode`. */
    wrap?: (host: ReactElement) => ReactElement;
    /** The widget loaders of both configs. The default ones are preloaded. */
    loaders?: FormInitConfig<StubComponent>['widgetLoaders'];
    /** The data of both configs. */
    data?: FormInitConfig<StubComponent>['data'];
  };

  /**
   * Mounts a form, then passes a new config, and the effect of the host makes its calls.
   *
   * @param onNewConfig - The calls of the host for the form of the new config.
   * @param options - Another parent element of the host, other widget loaders, and other data.
   * @returns The names of the form events that came after the new config.
   */
  const eventNamesAfterNewConfig = async (
    onNewConfig: (form: FormComponentHandle) => void,
    { wrap = (host) => host, loaders = widgetLoaders, data = {} }: NewConfigOptions = {},
  ) => {
    const configOfSpec = () =>
      buildConfig({ formDef: configDefinition, widgetLoaders: loaders, data });
    const eventNames: string[] = [];
    const formEvent = (event: { name: string }) => eventNames.push(event.name);
    await render(wrap(<Host config={configOfSpec()} formEvent={formEvent} />));
    eventNames.length = 0;
    hookOutputs.length = 0;

    await renderAgain(
      wrap(<Host config={configOfSpec()} formEvent={formEvent} onNewConfig={onNewConfig} />),
    );
    return eventNames;
  };

  it('gives a call of a host effect after a new config to the form of the new config', async () => {
    const oldStores = storeRecorder();
    const newStores = storeRecorder();
    await render(<Host config={buildConfig({ middlewares: [oldStores.middleware] })} />);

    await renderAgain(
      <Host
        config={buildConfig({ middlewares: [newStores.middleware] })}
        onNewConfig={(form) => form.replaceDefinition(nextDefinition)}
      />,
    );

    expect(byId('email')).not.toBeNull();
    expect(actionTypes(oldStores.actionsByStore[0])).not.toContain('REPLACE_DEFINITION');
    expect(newStores.actionsByStore).toHaveLength(1);
    expect(newStores.actionsByStore[0]).toContainEqual({
      type: 'REPLACE_DEFINITION',
      payload: { formDef: nextDefinition },
    });
  });

  it('applies a call that follows a kept health call in call order', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const newStores = storeRecorder();
    const healths: FormHealth[] = [];
    await render(<Host config={buildConfig()} />);

    await renderAgain(
      <Host
        config={buildConfig({ middlewares: [newStores.middleware] })}
        formHealth={(health) => healths.push(health)}
        onNewConfig={(form) => {
          form.setHealth(hostError);
          form.replaceDefinition(nextDefinition);
          form.setHealth({ status: 'ok' });
        }}
      />,
    );

    // The start of the form, then the three calls of the host in their order.
    expect(actionTypes(newStores.actionsByStore[0])).toEqual([
      'INITIALIZE',
      'SET_DATA',
      'SET_META',
      'SET_FORM_HEALTH',
      'REPLACE_DEFINITION',
      'SET_FORM_HEALTH',
    ]);
    expect(healths).toEqual([{ status: 'ok' }, hostError, { status: 'ok' }]);
    expect(byId('email')).not.toBeNull();
  });

  it('gives getData in a host callback during the kept calls the data of the calls that the form applied', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const captured: { form: FormComponentHandle | null; data: unknown[] } = {
      form: null,
      data: [],
    };
    let okHealths = 0;
    await render(<Host config={buildConfig()} />);

    await renderAgain(
      <Host
        config={buildConfig()}
        formHealth={(health) => {
          if (health.status !== 'ok' || captured.form === null) {
            return;
          }
          okHealths += 1;
          // The second `ok` is the last kept call, after the form removed `lastName`.
          if (okHealths === 2) {
            const data = captured.form.getData();
            captured.data.push(data);
            captured.form.setData({ ...data, email: 'ada@example.com' });
          }
        }}
        onNewConfig={(form) => {
          captured.form = form;
          form.setHealth(hostError);
          form.setData({ firstName: 'Ada', lastName: 'Byron' });
          form.replaceDefinition(definition([firstName, email]));
          form.setHealth({ status: 'ok' });
        }}
      />,
    );

    expect(captured.data).toHaveLength(1);
    expect(captured.data[0]).toMatchObject({ firstName: 'Ada' });
    expect(captured.data[0]).not.toHaveProperty('lastName');
    const dataAfterStart = captured.form?.getData();
    expect(dataAfterStart).toEqual({ firstName: 'Ada', email: 'ada@example.com' });
  });

  it('gives getData before the start of the next new config the data of its own kept calls', async () => {
    const seen: unknown[] = [];
    const keepAndRead = (value: string) => (form: FormComponentHandle) => {
      form.setHealth({ status: 'ok' });
      form.setData({ firstName: value });
      seen.push(form.getData());
    };
    await render(<Host config={buildConfig()} />);

    await renderAgain(<Host config={buildConfig()} onNewConfig={keepAndRead('Ada')} />);
    await renderAgain(<Host config={buildConfig()} onNewConfig={keepAndRead('Grace')} />);

    expect(seen).toHaveLength(2);
    expect(seen[0]).toMatchObject({ firstName: 'Ada' });
    expect(seen[1]).toMatchObject({ firstName: 'Grace' });
  });

  it.each([{ healthCallFirst: true }, { healthCallFirst: false }])(
    'mounts only the widgets of a definition that the effect of the host sends, so only they send load (a health call before it: $healthCallFirst)',
    async ({ healthCallFirst }) => {
      const eventNames = await eventNamesAfterNewConfig((form) => {
        if (healthCallFirst) {
          form.setHealth({ status: 'ok' });
        }
        form.replaceDefinition(definitionOfHost);
      });

      expect(eventNames).toEqual(['firstNameOfHostLoaded', 'emailLoaded']);
      // No render of the input that only the definition of the config has.
      expect(rendersOf('lastName')).toBe(0);
      expect(rendersOf('firstName')).toBe(1);
      expect(byId('lastName')).toBeNull();
      expect(byId('email')).not.toBeNull();
    },
  );

  it('sends only the load events of a definition that follows a kept health call, in StrictMode', async () => {
    const eventNames = await eventNamesAfterNewConfig(
      (form) => {
        form.setHealth({ status: 'ok' });
        form.replaceDefinition(definitionOfHost);
      },
      { wrap: (host) => <StrictMode>{host}</StrictMode> },
    );

    expect(eventNames).toEqual(['firstNameOfHostLoaded', 'emailLoaded']);
    expect(byId('lastName')).toBeNull();
    expect(byId('email')).not.toBeNull();
  });

  it('sends only the load events of a definition that follows a kept health call when the widget components load in an effect', async () => {
    // New loader functions, so no preload has their components.
    const loadersWithoutPreload = {
      ...widgetLoaders,
      flex: () => widgetLoaders.flex(),
      textinput: () => widgetLoaders.textinput(),
    };

    const eventNames = await eventNamesAfterNewConfig(
      (form) => {
        form.setHealth({ status: 'ok' });
        form.replaceDefinition(definitionOfHost);
      },
      { loaders: loadersWithoutPreload },
    );

    expect(eventNames).toEqual(['firstNameOfHostLoaded', 'emailLoaded']);
    expect(rendersOf('lastName')).toBe(0);
    expect(byId('lastName')).toBeNull();
    expect(byId('email')).not.toBeNull();
  });

  it('mounts the widgets when a health call is the only kept call', async () => {
    const eventNames = await eventNamesAfterNewConfig((form) => form.setHealth({ status: 'ok' }));

    expect(eventNames).toEqual(['firstNameOfConfigLoaded', 'lastNameLoaded']);
    expect(rendersOf('firstName')).toBe(1);
    expect(rendersOf('lastName')).toBe(1);
  });

  it('mounts the widgets with the data of a kept setData call', async () => {
    await eventNamesAfterNewConfig((form) => {
      form.setHealth({ status: 'ok' });
      form.setData({ firstName: 'Ada' });
    });

    // One render, so the input never showed the data of the config.
    expect(rendersOf('firstName')).toBe(1);
    expect(lastHookOutput<InputHookOutput<string>>('firstName').templateData.value).toBe('Ada');
  });

  it('mounts the widgets of the config while a kept definition waits for an error of the host', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const captured: { form: FormComponentHandle | null } = { form: null };
    const eventNames = await eventNamesAfterNewConfig((form) => {
      captured.form = form;
      form.setHealth(hostError);
      form.replaceDefinition(definitionOfHost);
    });

    expect(eventNames).toEqual(['firstNameOfConfigLoaded', 'lastNameLoaded']);
    expect(byId('lastName')).not.toBeNull();
    expect(byId('email')).toBeNull();

    await act(async () => captured.form?.setHealth({ status: 'ok' }));

    // The input `firstName` stays, so it sends no second load event.
    expect(eventNames).toEqual(['firstNameOfConfigLoaded', 'lastNameLoaded', 'emailLoaded']);
    expect(byId('lastName')).toBeNull();
    expect(byId('email')).not.toBeNull();
  });

  it.each([
    {
      reason: 'a repeater row that the form cannot build',
      formDef: definition([
        withLoadEvent(firstName, 'firstNameOfHostLoaded'),
        withLoadEvent(email, 'emailLoaded'),
        brokenRepeater,
      ]),
      data: { broken: [{}] },
      code: '[11]',
    },
    {
      reason: 'a uid that two widgets have',
      formDef: definition([
        withLoadEvent(firstName, 'firstNameOfHostLoaded'),
        withLoadEvent({ ...email, uid: 'firstName' }, 'emailLoaded'),
      ]),
      data: {},
      code: '[21]',
    },
  ])(
    'mounts the widgets of the config when the effect of the host sends a definition with $reason',
    async ({ formDef, data, code }) => {
      // The form logs its health error, which is expected here.
      const consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined);

      const eventNames = await eventNamesAfterNewConfig(
        (form) => {
          form.setHealth({ status: 'ok' });
          form.replaceDefinition(formDef);
        },
        { data },
      );

      expect(consoleError).toHaveBeenCalledWith(
        'GolemUI form failed to initialize:',
        expect.stringContaining(code),
      );
      expect(eventNames).toEqual(['firstNameOfConfigLoaded', 'lastNameLoaded']);
      expect(byId('lastName')).not.toBeNull();
      expect(byId('email')).toBeNull();
    },
  );

  it('mounts the widgets of config.formDef first when the effect of the host sends a definition at the first mount', async () => {
    const eventNames: string[] = [];

    // The widget components of this spec are preloaded, so the first commit mounts the widgets.
    await render(
      <Host
        config={buildConfig({ formDef: configDefinition })}
        formEvent={(event) => eventNames.push(event.name)}
        onNewConfig={(form) => form.replaceDefinition(definitionOfHost)}
      />,
    );

    // The input `firstName` stays, so it sends no second load event.
    expect(eventNames).toEqual(['firstNameOfConfigLoaded', 'lastNameLoaded', 'emailLoaded']);
    expect(byId('lastName')).toBeNull();
    expect(byId('email')).not.toBeNull();
  });
});

describe('a prop that the new definition does not have', () => {
  type AnyHookOutput = InputHookOutput | LayoutHookOutput | ActionHookOutput | DisplayHookOutput;

  const targets: { kind: string; widget: WidgetJson }[] = [
    { kind: 'input', widget: { uid: 'target', kind: 'input', type: 'textinput', path: 'target' } },
    { kind: 'layout', widget: { uid: 'target', kind: 'layout', type: 'flex', children: [] } },
    { kind: 'action', widget: { uid: 'target', kind: 'action', type: 'button' } },
    { kind: 'display', widget: { uid: 'target', kind: 'display', type: 'text' } },
  ];

  it.each(targets)(
    'is not in the templateData of a widget of the kind $kind',
    async ({ widget }) => {
      const formRef = await mountForm(
        buildConfig({
          formDef: definition([{ ...widget, props: { hint: 'Old hint', size: 'small' } }]),
        }),
      );
      const before = lastHookOutput<AnyHookOutput>('target').templateData;
      expect(before).toMatchObject({ hint: 'Old hint', size: 'small' });

      await replace(formRef, definition([{ ...widget, props: { size: 'small' } }]));

      const after = lastHookOutput<AnyHookOutput>('target').templateData;
      expect(after).toMatchObject({ uid: 'target', size: 'small' });
      expect(after).not.toHaveProperty('hint');
      expect(after.props).toEqual({ size: 'small' });
    },
  );
});

describe('an input that gets another path', () => {
  const first = (path: string, extra: WidgetJson = {}) =>
    textInput('first', 'First name', { path, ...extra });

  it('builds a new component, which shows the value at the new path and writes to it', async () => {
    const formRef = await mountForm(
      buildConfig({
        formDef: definition([first('firstName')]),
        data: { firstName: 'Ada', givenName: 'Grace' },
      }),
    );
    const input = requireInput('first');

    await replace(formRef, definition([first('givenName')]));

    const inputOfNewPath = requireInput('first');
    expect(inputOfNewPath).not.toBe(input);
    expect(inputOfNewPath.value).toBe('Grace');

    await typeInto(inputOfNewPath, 'Linus');

    expect(requireHandle(formRef).getData()).toEqual({ givenName: 'Linus' });
  });

  it('sends the load event again, because the input starts as a new input', async () => {
    const eventNames: string[] = [];
    const formRef = await mountForm(
      buildConfig({ formDef: definition([first('firstName', { on: { load: 'firstLoaded' } })]) }),
      { formEvent: (event) => eventNames.push(event.name) },
    );
    expect(eventNames).toEqual(['firstLoaded']);

    await replace(formRef, definition([first('givenName', { on: { load: 'firstLoaded' } })]));

    expect(eventNames).toEqual(['firstLoaded', 'firstLoaded']);
  });

  it('sends no load event for an input that keeps its path and gets another load event name', async () => {
    const eventNames: string[] = [];
    const formRef = await mountForm(
      buildConfig({ formDef: definition([first('firstName', { on: { load: 'loadedBefore' } })]) }),
      { formEvent: (event) => eventNames.push(event.name) },
    );

    await replace(formRef, definition([first('firstName', { on: { load: 'loadedAfter' } })]));

    expect(eventNames).toEqual(['loadedBefore']);
  });
});

describe('a widget that gets a new component', () => {
  it('is a widget that moves into another layout: it keeps its value and sends load again', async () => {
    const eventNames: string[] = [];
    const loaded = { ...firstName, on: { load: 'firstNameLoaded' } };
    const section = (children: WidgetJson[]) => ({
      uid: 'section',
      kind: 'layout',
      type: 'flex',
      children,
    });
    const formRef = await mountForm(buildConfig({ formDef: definition([loaded, section([])]) }), {
      formEvent: (event) => eventNames.push(event.name),
    });
    const input = requireInput('firstName');
    await typeInto(input, 'Ada');

    await replace(formRef, definition([section([loaded])]));

    const movedInput = requireInput('firstName');
    expect(movedInput).not.toBe(input);
    expect(movedInput.value).toBe('Ada');
    expect(eventNames).toEqual(['firstNameLoaded', 'firstNameLoaded']);
  });

  it('is a root layout that gets another uid, in the place of the root, which has no key', async () => {
    const formRef = await mountForm();
    const rootNode = document.getElementById('root');

    await replace(formRef, {
      form: { uid: 'otherRoot', kind: 'layout', type: 'flex', children: [firstName, lastName] },
    });

    const otherRootNode = document.getElementById('otherRoot');
    expect(otherRootNode).not.toBeNull();
    expect(otherRootNode).not.toBe(rootNode);
  });

  it('is an input with another uid at the same path, in a layout that renders it with no key', async () => {
    const slot = (child: WidgetJson) => ({
      uid: 'slot',
      kind: 'layout',
      type: 'slot',
      children: [child],
    });
    const formRef = await mountForm(
      buildConfig({
        formDef: definition([slot(textInput('givenName', 'Given name', { path: 'firstName' }))]),
      }),
    );
    const input = requireInput('givenName');

    await replace(
      formRef,
      definition([slot(textInput('firstName', 'First name', { path: 'firstName' }))]),
    );

    expect(requireInput('firstName')).not.toBe(input);
  });

  it('is a widget that gets another type with the same component: it sends load again', async () => {
    const eventNames: string[] = [];
    const loaded = { ...firstName, on: { load: 'firstNameLoaded' } };
    const formRef = await mountForm(buildConfig({ formDef: definition([loaded]) }), {
      formEvent: (event) => eventNames.push(event.name),
    });
    const input = requireInput('firstName');

    await replace(formRef, definition([{ ...loaded, type: 'secondtextinput' }]));

    expect(requireInput('firstName')).not.toBe(input);
    expect(eventNames).toEqual(['firstNameLoaded', 'firstNameLoaded']);
  });

  it('is an action that gets another type with the same component: it sends load again', async () => {
    const eventNames: string[] = [];
    const save = { uid: 'save', kind: 'action', type: 'button', on: { load: 'saveLoaded' } };
    const formRef = await mountForm(buildConfig({ formDef: definition([firstName, save]) }), {
      formEvent: (event) => eventNames.push(event.name),
    });
    const button = byId('save');
    expect(button).not.toBeNull();

    await replace(formRef, definition([firstName, { ...save, type: 'secondbutton' }]));

    expect(byId('save')).not.toBe(button);
    expect(eventNames).toEqual(['saveLoaded', 'saveLoaded']);
  });
});

describe('a preload that ends between the render and the effect of a widget', () => {
  it('shows the widget, because the effect loads the type that its render did not have', async () => {
    const registryPrototype = Object.getPrototypeOf(new FormContext().widgetRegistry);
    const getIfLoaded = registryPrototype.getIfLoaded;
    let lateTypeReads = 0;
    // The first read, in the render, finds no component. The preload ends after it.
    vi.spyOn(registryPrototype, 'getIfLoaded').mockImplementation(function (
      this: unknown,
      type: unknown,
    ) {
      if (type === 'lateinput') {
        lateTypeReads += 1;
        if (lateTypeReads === 1) {
          return undefined;
        }
      }
      return getIfLoaded.call(this, type);
    });

    await mountForm(buildConfig({ formDef: definition([{ ...firstName, type: 'lateinput' }]) }));
    await act(async () => new Promise((resolve) => setTimeout(resolve, 0)));

    expect(lateTypeReads).toBeGreaterThan(1);
    expect(byId('firstName')).not.toBeNull();
  });
});

describe('the functions that a widget hook returns', () => {
  const formWithEvents = (suffix: string) =>
    definition([
      {
        uid: 'group',
        kind: 'layout',
        type: 'flex',
        on: { change: `groupChanged${suffix}` },
        children: [
          textInput('name', 'Name', {
            on: {
              change: `nameChanged${suffix}`,
              blur: `nameBlurred${suffix}`,
              filter: `nameFiltered${suffix}`,
            },
          }),
        ],
      },
      {
        uid: 'save',
        kind: 'action',
        type: 'button',
        label: 'Save',
        on: { click: `saved${suffix}` },
      },
      {
        uid: 'note',
        kind: 'display',
        type: 'text',
        props: { text: 'Note' },
        on: { click: `noteClicked${suffix}` },
      },
    ]);

  it('stay the same functions when a new definition gives the widget a new object', async () => {
    const formRef = await mountForm(buildConfig({ formDef: formWithEvents('Before') }));
    const inputBefore = lastHookOutput<InputHookOutput<string>>('name');
    const layoutBefore = lastHookOutput<LayoutHookOutput>('group');
    const actionBefore = lastHookOutput<ActionHookOutput>('save');
    const displayBefore = lastHookOutput<DisplayHookOutput>('note');

    await replace(formRef, formWithEvents('After'));

    const inputAfter = lastHookOutput<InputHookOutput<string>>('name');
    const layoutAfter = lastHookOutput<LayoutHookOutput>('group');
    const actionAfter = lastHookOutput<ActionHookOutput>('save');
    const displayAfter = lastHookOutput<DisplayHookOutput>('note');
    // Each widget rendered again for its new widget object.
    expect(inputAfter).not.toBe(inputBefore);
    expect(layoutAfter).not.toBe(layoutBefore);
    expect(actionAfter).not.toBe(actionBefore);
    expect(displayAfter).not.toBe(displayBefore);
    expect(inputAfter.onValueChanged).toBe(inputBefore.onValueChanged);
    expect(inputAfter.onRowRemoved).toBe(inputBefore.onRowRemoved);
    expect(inputAfter.onFilter).toBe(inputBefore.onFilter);
    expect(inputAfter.onBlur).toBe(inputBefore.onBlur);
    expect(inputAfter.injectValidationIssues).toBe(inputBefore.injectValidationIssues);
    expect(layoutAfter.onChange).toBe(layoutBefore.onChange);
    expect(actionAfter.onClick).toBe(actionBefore.onClick);
    expect(actionAfter.emitClick).toBe(actionBefore.emitClick);
    expect(actionAfter.onSubmit).toBe(actionBefore.onSubmit);
    expect(displayBefore.onClick).toBeTypeOf('function');
    expect(displayBefore.emitClick).toBeTypeOf('function');
    expect(displayAfter.onClick).toBe(displayBefore.onClick);
    expect(displayAfter.emitClick).toBe(displayBefore.emitClick);
  });

  it('send the event names of the new definition, also when a component kept them from before', async () => {
    const eventNames: string[] = [];
    const formRef = await mountForm(buildConfig({ formDef: formWithEvents('Before') }), {
      formEvent: (event) => eventNames.push(event.name),
    });
    const input = lastHookOutput<InputHookOutput<string>>('name');
    const layout = lastHookOutput<LayoutHookOutput>('group');
    const action = lastHookOutput<ActionHookOutput>('save');
    const display = lastHookOutput<DisplayHookOutput>('note');

    await replace(formRef, formWithEvents('After'));
    await act(async () => {
      input.onValueChanged('Ada');
      input.onFilter('Ad');
      input.onBlur();
      layout.onChange(undefined);
      action.onClick();
      action.emitClick('detail');
      display.onClick();
      display.emitClick('detail');
    });

    expect(eventNames).toEqual([
      'nameChangedAfter',
      'nameFilteredAfter',
      'nameBlurredAfter',
      'groupChangedAfter',
      'savedAfter',
      'savedAfter',
      'noteClickedAfter',
      'noteClickedAfter',
    ]);
  });

  it('submit with a kept onSubmit only when the new definition makes the button a submit button', async () => {
    const submits: unknown[] = [];
    const button = (extra: WidgetJson) => ({
      uid: 'save',
      kind: 'action',
      type: 'button',
      label: 'Save',
      ...extra,
    });
    const formRef = createRef<FormComponentHandle>();
    await render(
      <FormComponent
        ref={formRef}
        config={buildConfig({ formDef: definition([firstName, button({})]) })}
        validators={noopValidators}
        formSubmit={(event) => submits.push(event.data)}
      />,
    );
    const { onSubmit } = lastHookOutput<ActionHookOutput>('save');
    await act(async () => onSubmit());
    expect(submits).toEqual([]);

    await replace(formRef, definition([firstName, button({ actionType: 'submit' })]));
    await act(async () => onSubmit());

    expect(submits).toHaveLength(1);
  });

  it('mark the input touched with a kept onBlur when the form validates on blur', async () => {
    const stores = storeRecorder();
    const formRef = await mountForm(
      buildConfig({
        formDef: formWithEvents('Before'),
        validateOn: 'blur',
        middlewares: [stores.middleware],
      }),
    );
    const { onBlur } = lastHookOutput<InputHookOutput<string>>('name');

    await replace(formRef, formWithEvents('After'));
    await act(async () => onBlur());

    expect(lastHookOutput<InputHookOutput<string>>('name').templateData.touched).toBe(true);
    expect(stores.actionsByStore[0]).toContainEqual({
      type: 'ATTEMPT_VALIDATION',
      payload: { reason: 'blur', path: 'name', uid: 'name' },
    });
  });

  it('move the state of the rows with a kept onRowRemoved, and send the change event of the new definition', async () => {
    const eventNames: string[] = [];
    const users = (changeEvent: string) => ({
      uid: 'users',
      kind: 'input',
      type: 'repeater',
      path: 'users',
      on: { change: changeEvent },
      props: {
        template: {
          uid: 'userRow',
          kind: 'layout',
          type: 'flex',
          children: [{ uid: 'name', kind: 'input', type: 'textinput', path: 'users.items.name' }],
        },
      },
    });
    const formRef = await mountForm(
      buildConfig({
        formDef: definition([users('usersChangedBefore')]),
        data: { users: [{ name: 'Ada' }, { name: 'Linus' }, { name: 'Grace' }] },
      }),
      { formEvent: (event) => eventNames.push(event.name) },
    );
    // Only the name of the third row is touched.
    await act(async () => lastHookOutput<InputHookOutput<string>>('name[2]').onBlur());
    const { onRowRemoved } = lastHookOutput<InputHookOutput<unknown[]>>('users');

    await replace(formRef, definition([users('usersChangedAfter')]));
    await act(async () => onRowRemoved([{ name: 'Ada' }, { name: 'Grace' }], 1));

    expect(requireHandle(formRef).getData()).toEqual({
      users: [{ name: 'Ada' }, { name: 'Grace' }],
    });
    expect(lastHookOutput<InputHookOutput<string>>('name[0]').templateData.touched).toBe(false);
    expect(lastHookOutput<InputHookOutput<string>>('name[1]').templateData.touched).toBe(true);
    expect(eventNames).toEqual(['usersChangedAfter']);
  });
});
