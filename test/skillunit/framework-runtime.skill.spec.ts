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

const TARGET = './skills/golemui/references/framework-setup.md#runtime-methods';
type FormDef = GuiFormInitConfig['formDef'];

const formDef = {
  states: { shown: '$form.show === true' },
  form: [
    { uid: 'name', kind: 'input', type: 'textinput', path: 'name' },
    { uid: 'secret', kind: 'input', type: 'textinput', path: 'secret', include: { in: ['shown'] } },
  ],
} as unknown as FormDef;

const settle = async () => {
  for (let turn = 0; turn < 5; turn++) await new Promise((resolve) => setTimeout(resolve, 0));
};

function litForm(config: GuiFormInitConfig): FormElement {
  const form = document.createElement('gui-form') as FormElement;
  form.config = config;
  return form;
}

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

unit('framework-setup-runtime-behavior', { target: TARGET }, async (u) => {
  // 1. getData before and after start
  const typed = { name: 'Ada', secret: 'hidden', show: false };
  expect(litForm({ formDef }).getData()).toEqual({});
  const lit = litForm({ formDef, data: { name: 'Config' } });
  expect(lit.getData()).toEqual({ name: 'Config' });
  lit.setData(typed);
  expect(lit.getData()).toEqual(typed);

  document.body.append(lit);
  await settle();
  const react = await reactForm({ formDef, data: typed });
  for (const form of [lit, react.handle]) {
    const copy = form.getData();
    expect(copy).toEqual({ name: 'Ada', show: false });
    copy['name'] = 'changed';
    expect(form.getData()['name']).toBe('Ada');
  }
  lit.config = { formDef, data: lit.getData() };
  await settle();
  expect(lit.getData()).toEqual({ name: 'Ada', show: false });

  // 2. setData and setMeta replace state
  for (const form of [lit, react.handle]) {
    await act(async () => form.setData({ name: 'Ada' }));
    await settle();
    expect(form.getData()).toEqual({ name: 'Ada' });
    await act(async () => form.setMeta({ role: 'admin' }));
  }
  const store = (
    lit.querySelector('gui-core-form') as unknown as {
      context: { store: { getState(): { meta: unknown; touchedControls: Record<string, boolean> } } };
    }
  ).context.store;
  expect(store.getState().meta).toEqual({ role: 'admin' });
  lit.setMeta({ team: 'core' });
  await settle();
  expect(store.getState().meta).toEqual({ team: 'core' });

  // 3. replaceDefinition preserves data, touched state, and DOM element
  const nameInput = lit.querySelector('[data-cy="name_textinput"]');
  expect(nameInput).not.toBeNull();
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
    expect(form.getData()).toMatchObject({ name: 'Ada' });
  }
  expect(store.getState().touchedControls['name']).toBe(true);
  expect(lit.querySelector('[data-cy="name_textinput"]')).toBe(nameInput);

  await react.unmount();
  lit.remove();

  expect(u.section.codes()).toEqual(
    expect.arrayContaining([
      `${getData}()`,
      setData,
      `config.${data}`,
      `${setData}(data)`,
      `${setMeta}(meta)`,
      `${replaceDefinition}(formDef)`,
    ]),
  );
});
