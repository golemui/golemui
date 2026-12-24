import { describe, expect, it } from 'vitest';
import { createHistoryRouter } from './routers.js';
import { openCustomers } from './routes.spec.utils.js';

describe('the router of the browser history on a server', () => {
  it('gives the address `/` and each link, and reads no window', () => {
    expect('window' in globalThis).toBe(false);

    const router = createHistoryRouter({ basePath: '/crm/' });
    const { shown, core, issues, runtime } = openCustomers({ router, start: false });

    expect(router.location()).toBe('/');
    expect(shown()).toBe('customers');
    expect(core.parts.routes.hrefOf('/customers/1')).toBe('/crm/customers/1');
    runtime.dispose();
    expect(issues).toEqual([]);
  });
});
