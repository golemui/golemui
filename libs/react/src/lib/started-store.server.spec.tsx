import { preloadFormWidgets } from '@golemui/core';
import { renderToString } from 'react-dom/server';
import { beforeAll, describe, expect, it } from 'vitest';
import { FormComponent } from './FormComponent';
import { buildConfig, noopValidators, stubWidgetLoaders } from './ssr.fixture';
import { startStore } from './started-store.fixture';

describe('a server render of a form component with a started store', () => {
  beforeAll(async () => {
    await preloadFormWidgets({ widgetLoaders: stubWidgetLoaders });
  });

  it('has the values, the name and the direction of the store, sends no action and makes no subscription', () => {
    const { store, actionTypes, subscriptionCount } = startStore({
      data: { firstName: 'Grace', lastName: 'Hopper' },
      lang: 'ar',
    });

    const html = renderToString(
      <FormComponent config={buildConfig()} validators={noopValidators} startedStore={store} />,
    );

    expect(html).toContain('value="Grace"');
    expect(html).toContain('value="Hopper"');
    expect(html).toMatch(/<form[^>]* id="orders"/);
    expect(html).toMatch(/<form[^>]* dir="rtl"/);
    expect(actionTypes).toEqual([]);
    expect(subscriptionCount()).toBe(0);
  });
});
