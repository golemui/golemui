// @vitest-environment jsdom
import {
  type FormEvent,
  type FormInitConfig,
  preloadFormWidgets,
  type WithWidget,
} from '@golemui/core';
import { afterEach, beforeAll, beforeEach, describe, expect, it, type Mock, vi } from 'vitest';
import type { FormElement } from '../form/form.element';
import {
  afterLitRenderSchedule,
  type InputAdapter,
  type LayoutAdapter,
  lastAdapter,
  noopValidators,
  recordedAdapters,
  stubWidgetLoaders,
} from '../../ssr.fixture';
import { WidgetElement } from './widget-element';

/**
 * The `gui-widget` element: the two load paths of the component of a widget (preloaded, or
 * loaded after the connect), and a load that a new widget object makes useless.
 *
 * Run: npx vitest run --config libs/lit/vite.config.ts src/lib/components/widget/widget-element.spec.ts
 */

type StubConfig = FormInitConfig<WithWidget>;
type WidgetJson = Record<string, unknown>;
type Loader = () => Promise<unknown>;

// The registry keeps one load for each loader function, so each test makes its own loaders.
const loaderOfTextInput = () => vi.fn<Loader>(() => stubWidgetLoaders.textinput());

/** A loader of the stub textinput whose first load ends only when the test rejects it. */
const loaderRejectedByTheTest = () => {
  let rejectFirstLoad: (error: Error) => void = () => undefined;
  const loader: Mock<Loader> = vi.fn(() =>
    loader.mock.calls.length === 1
      ? new Promise((_resolve, reject) => {
          rejectFirstLoad = reject;
        })
      : stubWidgetLoaders.textinput(),
  );
  return { loader, rejectFirstLoad: (error: Error) => rejectFirstLoad(error) };
};

const formOf = (children: WidgetJson[], root: WidgetJson = {}) =>
  ({
    form: { uid: 'root', kind: 'layout', type: 'flex', children, ...root },
  }) as StubConfig['formDef'];

const inputOf = (uid: string, type: string, extra: WidgetJson = {}): WidgetJson => ({
  uid,
  kind: 'input',
  type,
  path: uid,
  ...extra,
});

let form: FormElement;

const mountForm = async (children: WidgetJson[], widgetLoaders: Record<string, Loader>) => {
  form = document.createElement('gui-core-form') as FormElement;
  form.validators = noopValidators;
  form.config = {
    formName: 'paths',
    formDef: formOf(children),
    widgetLoaders: {
      ...stubWidgetLoaders,
      ...widgetLoaders,
    } as unknown as StubConfig['widgetLoaders'],
    data: {},
  };
  document.body.append(form);
  await rendersAndLoads();
};

// A widget loaded on demand takes one more task to show.
const rendersAndLoads = async () => {
  await afterLitRenderSchedule();
  await afterLitRenderSchedule();
};

const replaceDefinition = async (children: WidgetJson[], root: WidgetJson = {}) => {
  form.replaceDefinition(formOf(children, root));
  await rendersAndLoads();
};

const loadErrorLines = (consoleError: { mock: { calls: unknown[][] } }) =>
  consoleError.mock.calls.filter(
    ([first]) => typeof first === 'string' && first.endsWith('could not be loaded'),
  );

beforeAll(async () => {
  await preloadFormWidgets({ widgetLoaders: stubWidgetLoaders });
});

beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
});

afterEach(() => {
  document.body.innerHTML = '';
  recordedAdapters.length = 0;
  vi.restoreAllMocks();
});

describe('the gui-widget element', () => {
  it('stays the parent of the element of its widget with display contents on both load paths, and never writes a style attribute', async () => {
    const setAttribute = vi.spyOn(Element.prototype, 'setAttribute');

    await mountForm([inputOf('preloaded', 'textinput'), inputOf('onDemand', 'lazyInput')], {
      lazyInput: loaderOfTextInput(),
    });

    const preloaded = form.querySelector('#host-paths-preloaded');
    const onDemand = form.querySelector('#host-paths-onDemand');
    expect(preloaded?.parentElement?.localName).toBe('gui-widget');
    expect(onDemand?.parentElement?.localName).toBe('gui-widget');
    const wrappers = [...form.querySelectorAll<HTMLElement>('gui-widget')];
    expect(wrappers).toHaveLength(3);
    expect(wrappers.map((wrapper) => wrapper.style.display)).toEqual([
      'contents',
      'contents',
      'contents',
    ]);
    const styleWrites = setAttribute.mock.calls.filter(
      ([name], index) =>
        name === 'style' && setAttribute.mock.contexts[index] instanceof WidgetElement,
    );
    expect(styleWrites).toEqual([]);
  });

  it('renders nothing for a gui-widget without a widget, also after a move in the document', async () => {
    const uncaughtErrors: unknown[] = [];
    const recordError = (event: ErrorEvent) => uncaughtErrors.push(event.error);
    window.addEventListener('error', recordError);
    const element = document.createElement('gui-widget') as WidgetElement;

    try {
      document.body.append(element);
      await element.updateComplete;
      element.remove();
      document.body.append(element);
      await element.updateComplete;
    } finally {
      window.removeEventListener('error', recordError);
    }

    expect(uncaughtErrors).toEqual([]);
    expect(element.children).toHaveLength(0);
  });
});

describe.each([
  { path: 'preloaded', shownType: 'textinput' },
  { path: 'loaded on demand', shownType: 'lazyInput' },
])(
  'a widget shown from a $path component that gets another type while that type loads',
  ({ shownType }) => {
    it('sets no load error when it gets its type back before the load fails, and loads the other type when it gets that type again', async () => {
      const slow = loaderRejectedByTheTest();
      await mountForm([inputOf('field', shownType)], {
        lazyInput: loaderOfTextInput(),
        slowInput: slow.loader,
      });
      expect(form.querySelector('input#field')).not.toBeNull();

      await replaceDefinition([inputOf('field', 'slowInput')]);
      expect(slow.loader).toHaveBeenCalledTimes(1);
      await replaceDefinition([inputOf('field', shownType, { label: 'Back' })]);
      slow.rejectFirstLoad(new Error('The import failed'));
      await rendersAndLoads();

      expect(form.health).toEqual({ status: 'ok' });
      expect(loadErrorLines(vi.mocked(console.error))).toEqual([]);
      expect(form.querySelector('input#field')?.getAttribute('data-label')).toBe('Back');

      await replaceDefinition([inputOf('field', 'slowInput', { label: 'Slow' })]);

      expect(slow.loader).toHaveBeenCalledTimes(2);
      expect(form.querySelector('input#field')?.getAttribute('data-label')).toBe('Slow');
    });
  },
);

describe('a widget that gets a new object of its new type while that type loads', () => {
  // Only an element loaded on demand stays while the component of a new type loads.
  it('keeps the widget of the element of the type before, and gives the new object to the element of the new type', async () => {
    let endLoad: () => void = () => undefined;
    const slowInput = vi.fn<Loader>(
      () =>
        new Promise((resolve) => {
          endLoad = () => resolve(stubWidgetLoaders.textinput());
        }),
    );
    await mountForm([inputOf('field', 'lazyInput', { on: { change: 'lazyChanged' } })], {
      lazyInput: loaderOfTextInput(),
      slowInput,
    });
    const names: string[] = [];
    form.addEventListener('formEvent', (event) =>
      names.push((event as CustomEvent<FormEvent>).detail.name),
    );

    await replaceDefinition([inputOf('field', 'slowInput', { on: { change: 'slowChanged' } })]);
    await replaceDefinition([inputOf('field', 'slowInput', { on: { change: 'slowRenamed' } })]);
    lastAdapter<InputAdapter<string>>('field').onValueChanged('Ada');

    expect(slowInput).toHaveBeenCalledTimes(1);
    expect(form.querySelector('input#field')).not.toBeNull();
    expect(names).toEqual(['lazyChanged']);

    endLoad();
    await rendersAndLoads();
    lastAdapter<InputAdapter<string>>('field').onValueChanged('Grace');

    expect(names).toEqual(['lazyChanged', 'slowRenamed']);
  });
});

describe('a widget whose type changes while its form is out of the document', () => {
  it('loads the new type only when the form is in the document again', async () => {
    const lazyFlex = vi.fn<Loader>(() => stubWidgetLoaders.flex());
    await mountForm([inputOf('firstName', 'textinput')], { lazyFlex });

    form.remove();
    await replaceDefinition([inputOf('firstName', 'textinput')], { type: 'lazyFlex' });

    expect(lazyFlex).not.toHaveBeenCalled();

    document.body.append(form);
    await rendersAndLoads();

    expect(lazyFlex).toHaveBeenCalledTimes(1);
    expect(form.querySelector('#host-paths-root')?.localName).toBe('gui-stub-flex');
    expect(form.querySelector('input#firstName')).not.toBeNull();
  });
});

// The root widget gets each new widget object from the render of the form, before its own update
// for the change of its error.
describe('a root widget loaded on demand that gets a type in the fallback and then its type again', () => {
  it('shows a new element of its type', async () => {
    const otherLazyFlex = vi.fn<Loader>(() => stubWidgetLoaders.flex());
    const lazyFlexRoot = { type: 'lazyFlex' };
    await mountForm([inputOf('firstName', 'textinput')], {
      lazyFlex: () => stubWidgetLoaders.flex(),
      otherLazyFlex,
    });
    await replaceDefinition([inputOf('firstName', 'textinput')], lazyFlexRoot);
    const elementBefore = form.querySelector('#host-paths-root');
    expect(elementBefore?.localName).toBe('gui-stub-flex');

    await replaceDefinition([inputOf('firstName', 'textinput')], {
      type: 'otherLazyFlex',
      props: { title: 'Total: {{ $form.price.toFixed(2) }}' },
    });

    expect(otherLazyFlex).toHaveBeenCalledTimes(1);
    expect(form.querySelector('.gui-widget-error')?.textContent).toContain('otherLazyFlex[root]');
    expect(form.querySelector('#host-paths-root')).toBeNull();

    await replaceDefinition([inputOf('firstName', 'textinput')], lazyFlexRoot);

    expect(form.querySelector('.gui-widget-error')).toBeNull();
    const elementAfter = form.querySelector('#host-paths-root');
    expect(elementAfter?.localName).toBe('gui-stub-flex');
    expect(elementAfter).not.toBe(elementBefore);
    expect(form.querySelector('input#firstName')).not.toBeNull();
  });
});

describe('a root widget loaded on demand whose load ends while it shows the fallback', () => {
  it('makes its element from the widget of the definition that removes the error, and sends the event name of that definition', async () => {
    const lazyFlex = vi.fn<Loader>(() => stubWidgetLoaders.flex());
    await mountForm([inputOf('firstName', 'textinput')], { lazyFlex });
    await replaceDefinition([inputOf('firstName', 'textinput')], {
      type: 'lazyFlex',
      props: { title: 'Total: {{ $form.price.toFixed(2) }}' },
      on: { change: 'failedRootChanged' },
    });
    expect(lazyFlex).toHaveBeenCalledTimes(1);
    expect(form.querySelector('.gui-widget-error')?.textContent).toContain('lazyFlex[root]');

    await replaceDefinition([inputOf('firstName', 'textinput')], {
      type: 'lazyFlex',
      on: { change: 'rootChanged' },
    });
    expect(form.querySelector('.gui-widget-error')).toBeNull();
    const names: string[] = [];
    form.addEventListener('formEvent', (event) =>
      names.push((event as CustomEvent<FormEvent>).detail.name),
    );
    lastAdapter<LayoutAdapter>('root').onChange();

    expect(names).toEqual(['rootChanged']);
  });
});

describe('a widget loaded on demand whose form moves in the document', () => {
  it('sends the event name of a new definition that comes in the same task as the move', async () => {
    await mountForm([inputOf('field', 'lazyInput', { on: { change: 'fieldChanged' } })], {
      lazyInput: loaderOfTextInput(),
    });
    const element = form.querySelector('#host-paths-field');

    form.remove();
    document.body.append(form);
    form.replaceDefinition(
      formOf([inputOf('field', 'lazyInput', { on: { change: 'fieldRenamed' } })]),
    );
    await rendersAndLoads();
    const names: string[] = [];
    form.addEventListener('formEvent', (event) =>
      names.push((event as CustomEvent<FormEvent>).detail.name),
    );
    lastAdapter<InputAdapter<string>>('field').onValueChanged('Ada');

    expect(form.querySelector('#host-paths-field')).toBe(element);
    expect(names).toEqual(['fieldRenamed']);
  });
});

/** The element of a widget, with the fields of its widget that the tests read. */
type ShownElement = HTMLElement & {
  widget: { label?: string; on?: Record<string, string> };
};

const recordFormEventNames = () => {
  const names: string[] = [];
  form.addEventListener('formEvent', (event) =>
    names.push((event as CustomEvent<FormEvent>).detail.name),
  );
  return names;
};

describe('a widget of a type loaded on demand that gets a preloaded type and then its type again', () => {
  it('shows a new element made from the new widget object, which sends the load event of that object', async () => {
    await mountForm([inputOf('field', 'lazyInput', { on: { load: 'shown', change: 'changedA' } })], {
      lazyInput: loaderOfTextInput(),
    });
    const elementBefore = form.querySelector('#host-paths-field');
    await replaceDefinition([inputOf('field', 'textinput')]);
    expect(form.querySelector('#host-paths-field')).not.toBe(elementBefore);
    const names = recordFormEventNames();

    await replaceDefinition([
      inputOf('field', 'lazyInput', { on: { load: 'shown2', change: 'changedB' } }),
    ]);
    lastAdapter<InputAdapter<string>>('field').onValueChanged('Ada');

    const elementAfter = form.querySelector<ShownElement>('#host-paths-field');
    expect(names).toEqual(['shown2', 'changedB']);
    expect(elementAfter?.widget.on).toEqual({ load: 'shown2', change: 'changedB' });
    expect(elementAfter).not.toBe(elementBefore);
  });
});

describe('a widget loaded on demand whose type a later preload of the same loader functions makes preloaded', () => {
  it('keeps its element and the focus for a new object of the widget, and sends no second load event', async () => {
    const textinput = loaderOfTextInput();
    await mountForm([inputOf('name', 'textinput', { label: 'Name', on: { load: 'nameLoaded' } })], {
      textinput,
    });
    const element = form.querySelector('#host-paths-name');
    const input = form.querySelector<HTMLInputElement>('input#name');
    input?.focus();
    expect(document.activeElement).toBe(input);
    const names = recordFormEventNames();

    // For example the preload of a second form of the page.
    await preloadFormWidgets({ widgetLoaders: { textinput } });
    await replaceDefinition([
      inputOf('name', 'textinput', { label: 'Full name', on: { load: 'nameLoaded' } }),
    ]);

    const shown = form.querySelector<ShownElement>('#host-paths-name');
    expect(names).toEqual([]);
    expect(shown).toBe(element);
    expect(shown?.widget.label).toBe('Full name');
    expect(document.activeElement).toBe(input);
  });
});
