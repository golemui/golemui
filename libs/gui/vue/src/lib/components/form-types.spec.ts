import type { WidgetErrors } from '@golemui/core';
import { defineComponent, h } from 'vue';
import { describe, expect, it } from 'vitest';
import type { GuiForm } from './Form';
import type { GuiFormEmits, GuiFormProps } from './Form.types';

const CustomFallback = defineComponent({
  name: 'CustomFallback',
  props: { error: { type: Object, required: true }, widget: { type: Object, required: true } },
  setup() {
    return () => h('div', { class: 'custom-fallback' });
  },
});

describe('the types of GuiForm', () => {
  it('accept a component as the widgetErrorFallback and give the widget-errors handler the report', () => {
    type GuiFormInstanceProps = InstanceType<typeof GuiForm>['$props'];
    const acceptsFallback = (fallback: GuiFormProps['widgetErrorFallback']) => fallback;
    const acceptsInstanceFallback = (fallback: GuiFormInstanceProps['widgetErrorFallback']) =>
      fallback;
    const acceptsHandler = (handler: (...args: GuiFormEmits['widget-errors']) => void) => handler;
    const acceptsInstanceHandler = (handler: GuiFormInstanceProps['onWidget-errors']) => handler;
    const readReport = (report: WidgetErrors) => Object.keys(report);

    expect(acceptsFallback(CustomFallback)).toBe(CustomFallback);
    expect(acceptsInstanceFallback(CustomFallback)).toBe(CustomFallback);
    expect(acceptsHandler(readReport)).toBe(readReport);
    expect(acceptsInstanceHandler(readReport)).toBe(readReport);

    // @ts-expect-error The fallback is a component.
    acceptsFallback('fallback');
    // @ts-expect-error The fallback is a component.
    acceptsInstanceFallback('fallback');
    // @ts-expect-error The handler gets the report of the widget errors.
    acceptsHandler((report: string) => report);
    // @ts-expect-error The handler gets the report of the widget errors.
    acceptsInstanceHandler((report: string) => report);
  });
});
