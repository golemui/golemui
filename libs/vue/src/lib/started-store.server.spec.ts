import { type InputWidget, preloadFormWidgets, type WithWidget } from '@golemui/core';
import { type Component, createSSRApp, defineComponent, h, onServerPrefetch } from 'vue';
import { renderToString } from 'vue/server-renderer';
import { beforeAll, describe, expect, it } from 'vitest';
import { useInputWidget } from './composables';
import FormComponent from './FormComponent.vue';
import { buildConfig, noopValidators, stubWidgetLoaders } from './ssr.fixture';
import { startStore } from './started-store.fixture';

/** An input that gets its value in the server render, as one that asks a server for it. */
const StubLoadedInput = defineComponent({
  name: 'StubLoadedInput',
  props: { widget: { type: Object, required: true } },
  setup(props) {
    const { templateData, onValueChanged } = useInputWidget<string>(
      props.widget as InputWidget<string, string>,
    );
    onServerPrefetch(async () => {
      await Promise.resolve();
      onValueChanged('Value of the server');
    });
    return () => h('input', { value: templateData.value.value });
  },
});

const widgetLoaders = {
  ...stubWidgetLoaders,
  loadedInput: async () => StubLoadedInput as Component<WithWidget>,
};

const renderForm = (startedStore: ReturnType<typeof startStore>['store']) =>
  renderToString(
    createSSRApp({
      render: () =>
        h(FormComponent, {
          config: { ...buildConfig(), widgetLoaders },
          validators: noopValidators,
          startedStore,
        }),
    }),
  );

describe('a server render of a form component with a started store', () => {
  beforeAll(async () => {
    await preloadFormWidgets({ widgetLoaders });
  });

  it('has the values, the name and the direction of the store, and sends no action', async () => {
    const { store, actionTypes } = startStore({
      data: { firstName: 'Grace', lastName: 'Hopper' },
      lang: 'ar',
    });

    const html = await renderForm(store);

    expect(html).toContain('value="Grace"');
    expect(html).toContain('value="Hopper"');
    expect(html).toMatch(/<form[^>]* id="orders"/);
    expect(html).toMatch(/<form[^>]* dir="rtl"/);
    expect(actionTypes).toEqual([]);
  });

  it('leaves no subscription on the store', async () => {
    const { store, subscriptionCount, openSubscriptionCount } = startStore({
      formDef: {
        form: {
          uid: 'root',
          kind: 'layout',
          type: 'flex',
          children: [
            { kind: 'input', type: 'textinput', path: 'firstName' },
            { kind: 'action', type: 'button', uid: 'save', label: 'Save' },
            { kind: 'display', type: 'text', uid: 'note', props: { text: 'Note' } },
          ],
        },
      },
    });

    const html = await renderForm(store);

    expect(html).toContain('Save');
    expect(html).toContain('Note');
    // Two of the form component, and one of each widget: layout, input, button and text.
    expect(subscriptionCount()).toBe(6);
    expect(openSubscriptionCount()).toBe(0);
  });

  it('shows a value that a widget sets during the render', async () => {
    const { store, openSubscriptionCount } = startStore({
      formDef: {
        form: {
          uid: 'root',
          kind: 'layout',
          type: 'flex',
          children: [{ kind: 'input', type: 'loadedInput', path: 'firstName' }],
        },
      },
    });

    const html = await renderForm(store);

    expect(html).toContain('value="Value of the server"');
    expect(openSubscriptionCount()).toBe(0);
  });
});
