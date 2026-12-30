// @vitest-environment jsdom
import { preloadFormWidgets } from '@golemui/core';
import { guiCatalogTexts } from '@golemui/gui-shared/catalog-texts';
import { createAppRuntime, createMemoryRouter } from '@golemui/gui-shared/runtime';
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import type { GuiAppElement } from './components/app.element';
import './components/app.element';
import { widgetLoaders } from './widget.loaders';

const CUSTOMERS = [
  { id: 'c1', name: 'Ada' },
  { id: 'c2', name: 'Bob' },
];
const ORDERS = [
  { id: 'o1', customerId: 'c1', status: 'open', lines: [] },
  { id: 'o2', customerId: 'c2', status: 'open', lines: [] },
];

/** Lit renders on the microtask schedule, so a macrotask completes the nested renders. */
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

/** The text that the user reads in the input of the customer, in a list or in a field. */
function shownCustomer(element: GuiAppElement): string | undefined {
  const input = element.querySelector<HTMLInputElement | HTMLSelectElement>(
    'select[id*="customerId"], input[id*="customerId"]',
  );
  return input instanceof HTMLSelectElement
    ? input.selectedOptions[0]?.textContent?.trim()
    : input?.value;
}

beforeAll(async () => {
  const text = JSON.stringify(guiCatalogTexts.exampleApp);
  const loaders = Object.entries(widgetLoaders).filter(([type]) =>
    text.includes(`"type":"${type}"`),
  );
  await preloadFormWidgets({ widgetLoaders: Object.fromEntries(loaders) });
}, 30_000);

afterEach(() => {
  document.body.innerHTML = '';
});

describe('the example app of guiCatalogTexts', () => {
  // The customers are loaded when the second order opens, so its value comes after the choices.
  it('shows the name of the customer for each order that the user opens', async () => {
    const router = createMemoryRouter('/orders/o1');
    const runtime = createAppRuntime(guiCatalogTexts.exampleApp, {
      router,
      requests: {
        'orders.list': { readOnly: true, run: async () => [] },
        'orders.get': {
          readOnly: true,
          run: async ({ id }) => ORDERS.find((order) => order.id === id),
        },
        'orders.save': { run: async () => null },
        'orders.delete': { run: async () => null },
        'customers.list': { readOnly: true, run: async () => CUSTOMERS },
      },
    });
    const element = document.createElement('gui-app');
    element.runtime = runtime;
    document.body.append(element);
    const show = async () => {
      await settle();
      await runtime.idle();
      await settle();
    };

    await show();
    expect(shownCustomer(element)).toBe('Ada');

    router.push('/orders/o2');
    await show();
    expect(shownCustomer(element)).toBe('Bob');
  });
});
