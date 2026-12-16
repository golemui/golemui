// @vitest-environment jsdom
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { resumeServerRendered } from '@golemui/lit-utils';
import serverMarkup from './goldens/server-markup.html?raw';
import './ssr.fixture';

/**
 * Resume spec: loads the server markup (asserted by the server render spec) into the DOM,
 * verifies the defer-hydration hold, and verifies that resumeServerRendered replaces the
 * content the elements render with one live render while the app's children stay.
 */

// Lit renders on the microtask schedule, so waiting one macrotask completes every
// nested first render.
const afterLitRenderSchedule = () => new Promise((resolve) => setTimeout(resolve, 0));

const settle = async () => {
  await afterLitRenderSchedule();
  await afterLitRenderSchedule();
};

describe('resuming server-rendered standalone elements', () => {
  beforeAll(() => {
    // gui-tabs watches its size for the scroll shadows; jsdom has no ResizeObserver.
    vi.stubGlobal(
      'ResizeObserver',
      class {
        observe = vi.fn();
        unobserve = vi.fn();
        disconnect = vi.fn();
      },
    );
  });

  beforeEach(() => {
    document.body.innerHTML = serverMarkup;
  });

  it('holds the server markup unchanged while defer-hydration is present', async () => {
    const before = document.body.innerHTML;
    await settle();
    expect(document.body.innerHTML).toBe(before);
  });

  it('replaces the rendered content with one live render, without copies', async () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined);

    resumeServerRendered();
    await settle();

    expect(document.querySelectorAll('[defer-hydration]')).toHaveLength(0);
    for (const id of ['email', 'plan', 'terms', 'seats', 'setup']) {
      expect(document.querySelectorAll(`#${id}`), id).toHaveLength(1);
      expect(document.querySelectorAll(`label[for="${id}"]`), id).toHaveLength(1);
    }
    expect((document.getElementById('email') as HTMLInputElement).value).toBe('ada@example.com');
    expect((document.getElementById('plan') as HTMLSelectElement).value).toBe('team');
    expect((document.getElementById('terms') as HTMLInputElement).checked).toBe(true);
    expect((document.getElementById('seats') as HTMLInputElement).value).toBe('12');
    expect((document.getElementById('setup') as HTMLProgressElement).value).toBe(40);
    expect((document.getElementById('addons_1') as HTMLInputElement).checked).toBe(true);
    expect((document.getElementById('addons_0') as HTMLInputElement).checked).toBe(false);
    expect((document.getElementById('support_4') as HTMLInputElement).checked).toBe(true);
    expect(document.querySelectorAll('#support_4')).toHaveLength(1);
    expect(document.querySelectorAll('gui-spinner svg')).toHaveLength(1);
    expect(document.querySelector('gui-spinner [role="status"]')?.textContent).toBe(
      'Checking your coupon',
    );

    expect(errorSpy).not.toHaveBeenCalled();
    errorSpy.mockRestore();
  });

  it("keeps the app's children and runs the held connectedCallback", async () => {
    resumeServerRendered();
    await settle();

    const alert = document.querySelector('gui-alert') as HTMLElement;
    expect(alert.textContent).toBe('Yearly billing saves two months.');
    expect(alert.getAttribute('role')).toBe('alert');

    const tab = document.querySelector('gui-tab') as HTMLElement;
    expect(tab.textContent).toBe('Billing');
    expect(tab.getAttribute('role')).toBe('tab');
    expect(document.querySelector('gui-tab-panel')?.getAttribute('role')).toBe('tabpanel');
    expect(document.querySelector('gui-tab-panel > gui-select')).not.toBeNull();
  });

  it('makes a tooltip describe its target once it resumes, and keeps it closed', async () => {
    resumeServerRendered();
    await settle();

    const tooltip = document.querySelector('gui-tooltip') as HTMLElement;
    expect(tooltip.getAttribute('role')).toBe('tooltip');
    expect(tooltip.getAttribute('popover')).toBe('manual');
    expect(tooltip.hasAttribute('open')).toBe(false);
    expect(document.getElementById('plan-help-button')?.getAttribute('aria-describedby')).toBe(
      tooltip.id,
    );
  });

  it("creates the toaster's region once it resumes, closed and named", async () => {
    resumeServerRendered();
    await settle();

    const region = document.querySelector('gui-toaster > .gui-toaster__region') as HTMLElement;
    expect(region.getAttribute('popover')).toBe('manual');
    expect(region.getAttribute('aria-label')).toBe('Notifications');
    expect(region.dataset['placement']).toBe('top-end');
    expect(region.querySelector('ol')?.children).toHaveLength(0);
  });

  it('gives a menu, its items and its button their roles once it resumes', async () => {
    resumeServerRendered();
    await settle();

    const panel = document.getElementById('plan-actions') as HTMLElement;
    expect(panel.getAttribute('role')).toBe('menu');
    expect(panel.getAttribute('aria-labelledby')).toBe('plan-actions-button');
    const items = panel.querySelectorAll('button');
    for (const item of items) {
      expect(item.getAttribute('role')).toBe('menuitem');
      expect(item.getAttribute('tabindex')).toBe('-1');
    }
    expect(document.getElementById('plan-actions-button')?.getAttribute('aria-haspopup')).toBe(
      'menu',
    );
  });

  it('leaves the markup of a closed dialog as the server sent it', async () => {
    const dialog = () => document.querySelector('gui-dialog > dialog') as HTMLDialogElement;
    const before = dialog().outerHTML;
    resumeServerRendered();
    await settle();

    expect(dialog().open).toBe(false);
    expect(document.querySelector('gui-dialog')?.hasAttribute('open')).toBe(false);
    // The text input inside it resumed: only its server-rendered markers changed.
    expect(dialog().getAttributeNames()).toEqual(['id', 'aria-labelledby']);
    expect(before).toContain('id="plan-dialog"');
  });

  it('leaves the markup of a closed popover as the server sent it', async () => {
    const popover = () => document.querySelector('gui-popover') as HTMLElement;
    const before = popover().outerHTML;
    resumeServerRendered();
    await settle();

    // Only the hold goes: the element adds nothing the server markup lacks.
    expect(popover().outerHTML).toBe(before.replace(' defer-hydration=""', ''));
  });

  it('leaves a badge as the server sent it', async () => {
    const badge = () => document.querySelector('gui-badge') as HTMLElement;
    const before = badge().outerHTML;
    resumeServerRendered();
    await settle();

    // Only the hold goes: the element adds nothing the server markup lacks.
    expect(badge().outerHTML).toBe(before.replace(' defer-hydration=""', ''));
  });

  it('leaves a breadcrumb as the server sent it, and reports a pick after the resume', async () => {
    const breadcrumb = () => document.querySelector('gui-breadcrumb') as HTMLElement;
    const before = breadcrumb().outerHTML;
    resumeServerRendered();
    await settle();

    // Only the hold goes: the element writes nothing on its trail.
    expect(breadcrumb().outerHTML).toBe(before.replace(' defer-hydration=""', ''));
    const picked: string[] = [];
    breadcrumb().addEventListener('gui-action', (event) =>
      picked.push((event as CustomEvent<{ value: string }>).detail.value),
    );
    breadcrumb().querySelector('button')?.click();
    expect(picked).toEqual(['plans']);
  });

  it('leaves a menu as the server sent it, and opens a group after the resume', async () => {
    const menu = () => document.querySelector('gui-menu') as HTMLElement;
    const before = menu().outerHTML;
    resumeServerRendered();
    await settle();

    // Only the holds go: the element writes nothing until the user opens a group.
    expect(menu().outerHTML).toBe(before.replaceAll(' defer-hydration=""', ''));
    const toggles: unknown[] = [];
    menu().addEventListener('gui-toggle', (event) => toggles.push((event as CustomEvent).detail));
    const roles = menu().querySelector('[aria-controls="account-roles"]') as HTMLElement;
    roles.click();
    expect(roles.getAttribute('aria-expanded')).toBe('true');
    expect(document.getElementById('account-roles')?.hasAttribute('hidden')).toBe(false);
    expect(toggles).toEqual([{ open: true, value: 'roles' }]);
  });

  it('leaves a sidebar as the server sent it', async () => {
    const sidebar = () => document.querySelector('gui-sidebar') as HTMLElement;
    const before = sidebar().outerHTML;
    resumeServerRendered();
    await settle();

    // Only the hold goes: jsdom lays nothing out, so the layout stays the wide one.
    expect(sidebar().outerHTML).toBe(before.replace(' defer-hydration=""', ''));
  });

  it('leaves a table that fits as the server sent it', async () => {
    const table = () => document.querySelector('gui-table') as HTMLElement;
    const before = table().outerHTML;
    resumeServerRendered();
    await settle();

    // Only the hold goes: jsdom lays nothing out, so the table fits and needs no region.
    expect(table().outerHTML).toBe(before.replace(' defer-hydration=""', ''));
  });

  it('resumes a link, and a link it renders as text, with one render each', async () => {
    resumeServerRendered();
    await settle();

    expect(document.querySelectorAll('#terms-link')).toHaveLength(1);
    const link = document.getElementById('terms-link') as HTMLAnchorElement;
    expect(link.getAttribute('href')).toBe('/terms');
    expect(link.rel).toBe('ugc noopener noreferrer');
    expect(document.getElementById('unsafe-link')?.localName).toBe('span');
    expect(document.querySelectorAll('#unsafe-link')).toHaveLength(1);
    expect(document.querySelector('[href^="javascript"]')).toBeNull();
  });

  it('resumes a chart with one figure, and the message the client shows without a renderer', async () => {
    resumeServerRendered();
    await settle();

    expect(document.querySelectorAll('#seats-chart')).toHaveLength(1);
    const figure = document.getElementById('seats-chart') as HTMLElement;
    expect(figure.className).toContain('gui-chart--ratio-4-3');
    expect(figure.querySelectorAll('.gui-chart__plot')).toHaveLength(1);
    expect(figure.querySelector('figcaption')?.textContent).toBe('Seats by month');
    // The renderer was a property of the server render: the client has none.
    expect(figure.querySelector('.gui-chart__message')?.textContent).toBe(
      'Charts are not configured',
    );
  });

  it('accepts user input after the resume', async () => {
    resumeServerRendered();
    await settle();

    const element = document.querySelector('gui-textinput') as HTMLElement & { value?: string };
    const input = document.getElementById('email') as HTMLInputElement;
    input.value = 'grace@example.com';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    expect(element.value).toBe('grace@example.com');
  });

  it('takes a pasted code after the resume, without its separators', async () => {
    resumeServerRendered();
    await settle();

    const element = document.querySelector('gui-otp') as HTMLElement & { value?: string };
    const input = document.getElementById('pin') as HTMLInputElement;
    input.value = '987-654';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    await settle();
    expect(element.value).toBe('987654');
    expect(element.querySelectorAll('.gui-otp__box--filled')).toHaveLength(6);
  });

  it('resumes only the elements under the root it is given', async () => {
    const textinput = document.querySelector('gui-textinput') as HTMLElement;
    resumeServerRendered(textinput);
    await settle();

    expect(textinput.hasAttribute('defer-hydration')).toBe(false);
    expect(document.querySelectorAll('#email')).toHaveLength(1);
    expect(document.querySelector('gui-select')?.hasAttribute('defer-hydration')).toBe(true);
  });
});
