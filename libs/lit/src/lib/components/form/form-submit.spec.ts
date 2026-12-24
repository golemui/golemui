// @vitest-environment jsdom
import { preloadFormWidgets } from '@golemui/core';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import {
  afterLitRenderSchedule,
  buildConfig,
  noopValidators,
  reservedOnlyWidgetLoaders,
  stubWidgetLoaders,
} from '../../ssr.fixture';
import type { FormElement } from './form.element';

const widgetLoaders = { ...stubWidgetLoaders, grid: reservedOnlyWidgetLoaders.grid };

/** Mounts a form with a submit button inside a parent that listens to `submit`. */
async function mountForm(formOnlyWithSubmit: boolean) {
  const parentSubmit = vi.fn((event: Event) => event.defaultPrevented);
  const formSubmit = vi.fn();
  const parent = document.createElement('section');
  parent.addEventListener('submit', parentSubmit);
  parent.addEventListener('formSubmit', formSubmit);
  const element = document.createElement('gui-core-form') as FormElement;
  element.validators = noopValidators;
  element.formOnlyWithSubmit = formOnlyWithSubmit;
  // `FormElement.config` is typed with the widget instance, the fixture with the widget class.
  element.config = {
    ...buildConfig(),
    widgetLoaders,
    formDef: {
      form: [{ kind: 'action', type: 'button', uid: 'save', label: 'Save', actionType: 'submit' }],
    },
  } as unknown as FormElement['config'];
  parent.append(element);
  document.body.append(parent);
  await afterLitRenderSchedule();
  const form = element.querySelector('form') as HTMLFormElement;
  return { form, parentSubmit, formSubmit };
}

beforeAll(async () => {
  await preloadFormWidgets({ widgetLoaders });
});

afterEach(() => {
  document.body.innerHTML = '';
});

describe('the native submit event of a form', () => {
  it('reaches an element around the form, with its default action prevented', async () => {
    const { form, parentSubmit, formSubmit } = await mountForm(false);

    form.requestSubmit();

    expect(parentSubmit).toHaveBeenCalledTimes(1);
    expect(parentSubmit).toHaveReturnedWith(true);
    expect(formSubmit).toHaveBeenCalledTimes(1);
  });

  it('stops at the form of a running app, which still sends its own submit', async () => {
    const { form, parentSubmit, formSubmit } = await mountForm(true);

    form.requestSubmit();

    expect(parentSubmit).not.toHaveBeenCalled();
    expect(formSubmit).toHaveBeenCalledTimes(1);
  });
});
