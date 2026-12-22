// @vitest-environment jsdom
import { preloadFormWidgets, type InputWidget, type WithWidget } from '@golemui/core';
import { type FormComponentHandle, useInputWidget } from '@golemui/react';
import { act, createRef } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { GuiForm } from './components/Form';
import { widgetLoaders } from './widget.loaders';

/** A custom input under a type with a hyphen, as the rule of custom widget types asks. */
function MapPicker({ widget }: WithWidget) {
  const { uid, templateData, onValueChanged } = useInputWidget<string, Record<string, never>>(
    widget as InputWidget<string, string>,
  );
  const { value } = templateData;
  return (
    <button
      type="button"
      className="map-picker"
      data-uid={uid}
      data-type={widget.type}
      onClick={() => onValueChanged('Madrid')}
    >
      {value ?? 'none'}
    </button>
  );
}

const customWidgetLoaders = { 'acme-mapPicker': async () => MapPicker };

// A JSON definition, not `defineForm`, whose type asks for a `uid`: the input has none, so the form
// derives `<path>-<type>`, with the hyphen of the type in it.
const config = {
  formDef: {
    form: [{ kind: 'input', type: 'acme-mapPicker', path: 'place', props: { zoom: 3 } }],
  },
  customWidgetLoaders,
};

describe('a custom widget type with a hyphen', () => {
  let root: Root;
  let container: HTMLDivElement;

  beforeAll(async () => {
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    // Preloaded widgets render in the first commit, inside act.
    await preloadFormWidgets({
      widgetLoaders: { grid: widgetLoaders.grid, ...customWidgetLoaders },
    });
  });

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(async () => {
    await act(async () => root.unmount());
    container.remove();
  });

  it('renders, gets the uid <path>-<type> and writes its value', async () => {
    const formRef = createRef<FormComponentHandle>();
    await act(async () => root.render(<GuiForm ref={formRef} config={config} />));

    const picker = container.querySelector<HTMLButtonElement>('.map-picker');
    expect(picker?.dataset['type']).toBe('acme-mapPicker');
    expect(picker?.dataset['uid']).toBe('place-acme-mapPicker');
    expect(picker?.textContent).toBe('none');

    await act(async () => picker?.click());

    expect(picker?.textContent).toBe('Madrid');
    expect(formRef.current?.getData()).toEqual({ place: 'Madrid' });
  });
});
