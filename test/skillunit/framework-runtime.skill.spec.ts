// @vitest-environment jsdom
import { act, createElement, createRef } from 'react';
import { createRoot } from 'react-dom/client';
import { beforeAll, expect } from 'vitest';
import { key, unit } from 'skillunit/vitest';
import { preloadFormWidgets, type FormInitConfig } from '@golemui/core';
import { widgetLoaders as litLoaders, type FormElement } from '@golemui/gui-lit';
import { GuiForm, widgetLoaders as reactLoaders } from '@golemui/gui-react';
import { type GuiFormInitConfig } from '@golemui/gui-shared';
import { type FormComponentHandle } from '@golemui/react';

// The runtime methods of a form, on the `<gui-form>` element of Lit and vanilla JS and on the
// handle of the React `<GuiForm>`. Their own tests check the same for Angular and Vue.

const TARGET = './skills/golemui/references/framework-setup.md';
type FormDef = GuiFormInitConfig['formDef'];

/** A form whose `secret` input shows only while `show` is true. */
const formDef = {
  states: { shown: '$form.show === true' },
  form: [
    { uid: 'name', kind: 'input', type: 'textinput', path: 'name' },
    { uid: 'secret', kind: 'input', type: 'textinput', path: 'secret', include: { in: ['shown'] } },
  ],
} as unknown as FormDef;

/** Waits for the form to start and to render. */
const settle = async () => {
  for (let turn = 0; turn < 5; turn++) await new Promise((resolve) => setTimeout(resolve, 0));
};

/** A `<gui-form>` with this config, not in the page yet: it has not started. */
function litForm(config: GuiFormInitConfig): FormElement {
  const form = document.createElement('gui-form') as FormElement;
  form.config = config;
  return form;
}

/** A started React `<GuiForm>`, and its handle. */
async function reactForm(config: GuiFormInitConfig) {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  const container = document.createElement('div');
  document.body.append(container);
  const root = createRoot(container);
  const ref = createRef<FormComponentHandle>();
  await act(async () => root.render(createElement(GuiForm, { ref, config })));
  return {
    handle: ref.current as FormComponentHandle,
    unmount: () => act(async () => root.unmount()),
  };
}

beforeAll(async () => {
  await preloadFormWidgets({ widgetLoaders: litLoaders });
  await preloadFormWidgets({ widgetLoaders: reactLoaders });
});

const getData = key<FormComponentHandle>('getData');
const setData = key<FormComponentHandle>('setData');
const setMeta = key<FormComponentHandle>('setMeta');
const replaceDefinition = key<FormComponentHandle>('replaceDefinition');
const data = key<FormInitConfig>('data');

unit('framework-setup-get-data', { target: TARGET }, async (u) => {
  const typed = { name: 'Ada', secret: 'hidden', show: false };

  // Before the start: the last setData call, else config.data, else {}.
  expect(litForm({ formDef }).getData()).toEqual({});
  const lit = litForm({ formDef, data: { name: 'Config' } });
  expect(lit.getData()).toEqual({ name: 'Config' });
  lit.setData(typed);
  expect(lit.getData()).toEqual(typed);

  // Once started: a copy, without the values of hidden inputs.
  document.body.append(lit);
  await settle();
  const react = await reactForm({ formDef, data: typed });
  for (const form of [lit, react.handle]) {
    const copy = form.getData();
    expect(copy).toEqual({ name: 'Ada', show: false });
    copy['name'] = 'changed';
    expect(form.getData()['name']).toBe('Ada');
  }

  // A new config that takes getData() keeps what the form had.
  lit.config = { formDef, data: lit.getData() };
  await settle();
  expect(lit.getData()).toEqual({ name: 'Ada', show: false });
  await react.unmount();
  lit.remove();

  u.value(
    `- \`${getData}()\` returns a copy of the form data, the \`data\` a form event would carry now: the values of hidden inputs are left out. Before the form has started, it returns the data the form will start with (the last \`${setData}\` call, else \`config.${data}\`, else \`{}\`). To keep what the user typed across a new config, pass \`${getData}()\` as the \`${data}\` of the new config.`,
  );
});

unit('framework-setup-set-data', { target: TARGET }, async (u) => {
  const lit = litForm({ formDef, data: { name: 'Config', show: true } });
  document.body.append(lit);
  await settle();
  const react = await reactForm({ formDef, data: { name: 'Config', show: true } });
  for (const form of [lit, react.handle]) {
    // setData replaces the data: a key it does not give is gone.
    await act(async () => form.setData({ name: 'Ada' }));
    await settle();
    expect(form.getData()).toEqual({ name: 'Ada' });
    await act(async () => form.setMeta({ role: 'admin' }));
  }
  // setMeta replaces the meta of the store that the form reads.
  const store = (
    lit.querySelector('gui-core-form') as unknown as {
      context: { store: { getState(): { meta: unknown } } };
    }
  ).context.store;
  expect(store.getState().meta).toEqual({ role: 'admin' });
  lit.setMeta({ team: 'core' });
  await settle();
  expect(store.getState().meta).toEqual({ team: 'core' });
  await react.unmount();
  lit.remove();

  u.value(`- \`${setData}(data)\` / \`${setMeta}(meta)\` replace the form data / meta.`);
});

unit('framework-setup-replace-definition', { target: TARGET }, async (u) => {
  const lit = litForm({ formDef, data: { name: 'Ada', show: false } });
  document.body.append(lit);
  await settle();
  const react = await reactForm({ formDef, data: { name: 'Ada', show: false } });
  const nameInput = lit.querySelector('[data-cy="name_textinput"]');
  expect(nameInput).not.toBeNull();
  // The user leaves the name input: the form marks it touched.
  const store = (
    lit.querySelector('gui-core-form') as unknown as {
      context: { store: { getState(): { touchedControls: Record<string, boolean> } } };
    }
  ).context.store;
  nameInput?.dispatchEvent(new FocusEvent('blur'));
  await settle();
  expect(store.getState().touchedControls['name']).toBe(true);

  const next = {
    form: [
      { uid: 'name', kind: 'input', type: 'textinput', path: 'name' },
      { uid: 'age', kind: 'input', type: 'number', path: 'age' },
    ],
  } as unknown as FormDef;
  for (const form of [lit, react.handle]) {
    await act(async () => form.replaceDefinition(next));
    await settle();
    // The data stays.
    expect(form.getData()).toMatchObject({ name: 'Ada' });
  }
  // What the user did stays, and the widget with the same uid, type and path keeps its element.
  expect(store.getState().touchedControls['name']).toBe(true);
  expect(lit.querySelector('[data-cy="name_textinput"]')).toBe(nameInput);
  await react.unmount();
  lit.remove();

  u.value(
    `- \`${replaceDefinition}(formDef)\` gives the form a new definition while keeping its data and user interaction state; widgets with the same \`uid\`, \`type\`, and \`path\` keep their component.`,
  );
});
