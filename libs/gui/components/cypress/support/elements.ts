import type { RuleObject } from 'axe-core';
import { toast } from '../../src/lib/components/toast';
import type { ChartRenderer } from '../../src/lib/chart/types';
import type { FileItem, GuiVisibleItem } from '../../src/lib/types';

/** Every GolemUI element, with the props it needs to render something meaningful. */
export interface ElementCase {
  tag: string;
  /** Props set before the element connects. */
  props: Record<string, unknown>;
  /** Runs before the element connects, after its props are set. */
  setup?: (element: HTMLElement) => void;
  /** For a form control: the property that holds its value, and a sample value. */
  form?: { property: 'value' | 'values'; sample: unknown };
  /** axe rules off for this element, each with the reason next to it. */
  rules?: RuleObject;
  /** Nodes axe skips, each with the reason next to it. */
  exclude?: string[];
  /** Renders no children of its own: its host renders them. */
  hostRendersChildren?: boolean;
  /** Waits until the element is settled, such as an entry animation, before axe checks it. */
  ready?: () => void;
}

// A chart's drawing is its renderer's. This one draws a named image, as a library's accessible
// canvas would, and takes it away again: the contract checks the element's own markup.
const chartRenderer: ChartRenderer = {
  mount(element) {
    const drawn = document.createElement('div');
    drawn.setAttribute('role', 'img');
    drawn.setAttribute('aria-label', 'A bar chart');
    element.append(drawn);
    return { update: () => undefined, destroy: () => drawn.remove() };
  },
};

export const options = [
  { label: 'Red', value: 'red' },
  { label: 'Green', value: 'green' },
];

export const file: FileItem = {
  id: 'file-1',
  name: 'notes.txt',
  size: 3,
  type: 'text/plain',
  status: 'uploaded',
};

const singleDateRange = { start: '2026-03-01', end: '2026-03-05' };
const dateRange = [singleDateRange];
const singleDateTimeRange = { start: '2026-03-01T09:00:00', end: '2026-03-05T17:00:00' };
const dateTimeRange = [singleDateTimeRange];
const singleTimeRange = { start: '09:00:00', end: '17:00:00' };
const timeRange = [singleTimeRange];

// A listbox's options are its host's children: render them from the items the list reports, as
// an app does, so axe checks the listbox with its options.
const renderOptions = (list: HTMLElement) =>
  list.addEventListener('gui-visible-items-change', (event) => {
    list.querySelectorAll('[role="option"]').forEach((option) => option.remove());
    for (const item of (event as CustomEvent<GuiVisibleItem[]>).detail) {
      const option = document.createElement('div');
      option.id = item.id;
      option.setAttribute('role', 'option');
      option.setAttribute('aria-selected', String(item.selected));
      option.textContent = String(item.value);
      list.append(option);
    }
  });

// Without an upload service the whole field is inactive, and WCAG 1.4.3 exempts the text of
// inactive components from contrast: the message explaining why is inside it, and so is the name
// of a file it holds.
const inactiveUpload = ['.gui-file-upload__service-error', '.gui-file-upload__text'];

export const elements: ElementCase[] = [
  // Its items are the app's children: accordion.cy.ts checks it with them.
  { tag: 'gui-accordion', props: {}, hostRendersChildren: true },
  // Its message is the app's children: alert.cy.ts checks it with them.
  { tag: 'gui-alert', props: {}, hostRendersChildren: true },
  // Its text is the app's children: give it some, so axe checks its colors.
  {
    tag: 'gui-badge',
    props: { variant: 'success' },
    setup: (badge) => (badge.textContent = 'Paid'),
    hostRendersChildren: true,
  },
  // Its trail is the app's children: give it one, as breadcrumb.cy.ts does.
  {
    tag: 'gui-breadcrumb',
    props: {},
    setup: (breadcrumb) =>
      (breadcrumb.innerHTML =
        '<nav aria-label="Breadcrumb"><ol><li><button type="button" value="orders">Orders</button></li><li><a href="#2026">2026</a></li><li><span aria-current="page">A-1042</span></li></ol></nav>'),
    hostRendersChildren: true,
  },
  { tag: 'gui-button', props: { label: 'Save' } },
  // Icon-only: named by button-aria-label alone.
  { tag: 'gui-button', props: { icon: 'icon-close', buttonAriaLabel: 'Close' } },
  { tag: 'gui-link', props: { label: 'Docs', href: '/docs' } },
  // Icon-only, with the look of a button: named by link-aria-label alone.
  {
    tag: 'gui-link',
    props: { icon: 'icon-help', linkAriaLabel: 'Help', href: '/help', variant: 'button' },
  },
  { tag: 'gui-link', props: { label: 'Pricing', href: '/pricing', variant: 'outlined' } },
  // An href it does not follow: its label, as text.
  { tag: 'gui-link', props: { label: 'Docs', href: 'javascript:void(0)' } },
  {
    tag: 'gui-chart',
    props: {
      caption: 'Revenue by quarter',
      x: 'quarter',
      rows: [{ quarter: 'Q1', revenue: 12 }],
      series: [{ key: 'revenue', name: 'Revenue' }],
      dependencies: { charts: chartRenderer },
    },
  },
  // No renderer: a message in the box.
  { tag: 'gui-chart', props: { caption: 'Revenue by quarter' } },
  {
    tag: 'gui-calendar',
    props: { label: 'Day' },
    form: { property: 'value', sample: '2026-03-15' },
  },
  { tag: 'gui-checkbox', props: { label: 'I agree' }, form: { property: 'value', sample: true } },
  {
    tag: 'gui-checkbox-group',
    props: { label: 'Colors', options },
    form: { property: 'values', sample: ['red'] },
  },
  { tag: 'gui-currency', props: { label: 'Price' }, form: { property: 'value', sample: 12.5 } },
  { tag: 'gui-date', props: { label: 'Start' }, form: { property: 'value', sample: '2026-03-15' } },
  {
    tag: 'gui-date-picker',
    props: { label: 'Start' },
    form: { property: 'value', sample: '2026-03-15' },
  },
  {
    tag: 'gui-date-time',
    props: { label: 'Start' },
    form: { property: 'value', sample: '2026-03-15T10:30:00' },
  },
  {
    tag: 'gui-date-time-calendar',
    props: { label: 'Start' },
    form: { property: 'value', sample: '2026-03-15T10:30:00' },
  },
  {
    tag: 'gui-date-time-picker',
    props: { label: 'Start' },
    form: { property: 'value', sample: '2026-03-15T10:30:00' },
  },
  // Its dialog is the app's child: dialog.cy.ts checks it with one, open and closed.
  { tag: 'gui-dialog', props: {}, hostRendersChildren: true },
  {
    tag: 'gui-dropdown',
    props: { label: 'Color', items: options },
    form: { property: 'value', sample: 'red' },
  },
  { tag: 'gui-errors', props: { errors: ['Required'], touched: true } },
  {
    tag: 'gui-file-upload',
    props: { label: 'Avatar' },
    form: { property: 'value', sample: file },
    exclude: inactiveUpload,
  },
  { tag: 'gui-label', props: { label: 'Name', hint: 'Your full name' } },
  {
    tag: 'gui-list',
    props: { label: 'Color', items: options, valueField: 'value' },
    form: { property: 'value', sample: 'red' },
    setup: renderOptions,
    hostRendersChildren: true,
  },
  { tag: 'gui-markdown', props: { label: 'Bio' }, form: { property: 'value', sample: '# Hi' } },
  {
    tag: 'gui-markdown-text',
    props: { md: 'Hello', dependencies: { markdown: { parse: (md: string) => `<p>${md}</p>` } } },
  },
  // Its lists are the app's children: give it a group open in place, with the current page in it.
  // menu.cy.ts checks it closed too, and horizontal with a dropdown open.
  {
    tag: 'gui-menu',
    props: {},
    setup: (menu) =>
      (menu.innerHTML =
        '<nav aria-label="Main"><ul><li><a href="#home">Home</a></li><li><button type="button" aria-expanded="true" aria-controls="contract-settings">Settings</button><ul id="contract-settings"><li><button type="button" aria-current="page">Profile</button></li><li><button type="button" disabled>Archived</button></li></ul></li></ul></nav>'),
    hostRendersChildren: true,
  },
  // Its panel and items are the app's children: menu-button.cy.ts checks it with them, open and closed.
  { tag: 'gui-menu-button', props: {}, hostRendersChildren: true },
  {
    tag: 'gui-multi-dropdown',
    props: { label: 'Colors', items: options },
    form: { property: 'values', sample: ['red'] },
  },
  {
    tag: 'gui-multi-file-upload',
    props: { label: 'Files' },
    form: { property: 'values', sample: [file] },
    exclude: inactiveUpload,
  },
  {
    tag: 'gui-multi-list',
    props: { label: 'Colors', items: options, valueField: 'value' },
    form: { property: 'values', sample: ['red'] },
    setup: renderOptions,
    hostRendersChildren: true,
  },
  // Its name is the label its host renders, see `has-label`.
  { tag: 'gui-multi-select-trigger', props: {}, rules: { label: { enabled: false } } },
  { tag: 'gui-number', props: { label: 'Age' }, form: { property: 'value', sample: 42 } },
  { tag: 'gui-otp', props: { label: 'Code' }, form: { property: 'value', sample: '123456' } },
  {
    tag: 'gui-password',
    props: { label: 'Password' },
    form: { property: 'value', sample: 'secret' },
  },
  {
    tag: 'gui-pills',
    props: {
      items: [
        { key: 'a', label: 'Alpha' },
        { key: 'b', label: 'Beta' },
      ],
      removable: true,
    },
  },
  // Its panel is the app's child: popover.cy.ts checks it with one, open and closed.
  { tag: 'gui-popover', props: {}, hostRendersChildren: true },
  { tag: 'gui-progress', props: { label: 'Uploading', value: 40, showValue: true } },
  // Indeterminate: no value.
  { tag: 'gui-progress', props: { label: 'Uploading' } },
  {
    tag: 'gui-radiogroup',
    props: { label: 'Color', options },
    form: { property: 'value', sample: 'red' },
  },
  { tag: 'gui-rating', props: { label: 'Service' }, form: { property: 'value', sample: 4 } },
  {
    tag: 'gui-range-slider',
    props: { label: 'Price' },
    form: { property: 'value', sample: { start: 20, end: 60 } },
  },
  {
    tag: 'gui-range-calendar',
    props: { label: 'Trip' },
    form: { property: 'value', sample: singleDateRange },
  },
  {
    tag: 'gui-range-date',
    props: { label: 'Trip' },
    form: { property: 'value', sample: singleDateRange },
  },
  {
    tag: 'gui-range-date-picker',
    props: { label: 'Trip' },
    form: { property: 'value', sample: singleDateRange },
  },
  {
    tag: 'gui-multi-range-calendar',
    props: { label: 'Stay' },
    form: { property: 'value', sample: dateRange },
  },
  {
    tag: 'gui-multi-range-date',
    props: { label: 'Stay' },
    form: { property: 'value', sample: dateRange },
  },
  {
    tag: 'gui-multi-range-date-picker',
    props: { label: 'Stay' },
    form: { property: 'value', sample: dateRange },
  },
  {
    tag: 'gui-multi-range-date-time',
    props: { label: 'Stay' },
    form: { property: 'value', sample: dateTimeRange },
  },
  {
    tag: 'gui-multi-range-date-time-calendar',
    props: { label: 'Stay' },
    form: { property: 'value', sample: dateTimeRange },
  },
  {
    tag: 'gui-multi-range-date-time-picker',
    props: { label: 'Stay' },
    form: { property: 'value', sample: dateTimeRange },
  },
  {
    tag: 'gui-range-date-time',
    props: { label: 'Rental' },
    form: { property: 'value', sample: singleDateTimeRange },
  },
  {
    tag: 'gui-range-date-time-calendar',
    props: { label: 'Rental' },
    form: { property: 'value', sample: singleDateTimeRange },
  },
  {
    tag: 'gui-range-date-time-picker',
    props: { label: 'Rental' },
    form: { property: 'value', sample: singleDateTimeRange },
  },
  {
    tag: 'gui-range-time',
    props: { label: 'Shift' },
    form: { property: 'value', sample: singleTimeRange },
  },
  {
    tag: 'gui-range-time-picker',
    props: { label: 'Shift' },
    form: { property: 'value', sample: singleTimeRange },
  },
  {
    tag: 'gui-multi-range-time',
    props: { label: 'Shift' },
    form: { property: 'value', sample: timeRange },
  },
  {
    tag: 'gui-multi-range-time-picker',
    props: { label: 'Shift' },
    form: { property: 'value', sample: timeRange },
  },
  { tag: 'gui-slider', props: { label: 'Volume' }, form: { property: 'value', sample: 40 } },
  { tag: 'gui-spinner', props: { label: 'Loading results' } },
  // Its regions are the app's children: give it a toggle, a named side region and a main one, as
  // sidebar.cy.ts does.
  {
    tag: 'gui-sidebar',
    props: {},
    setup: (sidebar) =>
      (sidebar.innerHTML =
        '<button type="button" class="gui-sidebar__toggle" popovertarget="contract-nav" aria-label="Open menu"></button><aside class="gui-sidebar__side" id="contract-nav" popover aria-label="Main"><a href="#orders">Orders</a></aside><div class="gui-sidebar__main"><p>Orders this week</p></div>'),
    hostRendersChildren: true,
  },
  {
    tag: 'gui-select',
    props: { label: 'Color', options },
    form: { property: 'value', sample: 'red' },
  },
  // Its parts are the app's children: tabs.cy.ts checks it with them.
  // Its table is the app's children: give it a captioned one, as table.cy.ts does.
  {
    tag: 'gui-table',
    props: {},
    setup: (table) =>
      (table.innerHTML =
        '<table><caption>Open orders</caption><thead><tr><th scope="col">Order</th><th scope="col">Total</th></tr></thead><tbody><tr><td>A-1042</td><td class="gui-table__cell--end">1,280.50</td></tr></tbody></table>'),
    hostRendersChildren: true,
  },
  { tag: 'gui-tabs', props: {}, hostRendersChildren: true },
  {
    tag: 'gui-tags',
    props: { label: 'Tags' },
    form: { property: 'value', sample: ['lit', 'css'] },
  },
  { tag: 'gui-textarea', props: { label: 'Bio' }, form: { property: 'value', sample: 'Hello' } },
  { tag: 'gui-textinput', props: { label: 'Name' }, form: { property: 'value', sample: 'Ada' } },
  { tag: 'gui-time', props: { label: 'At' }, form: { property: 'value', sample: '10:30:00' } },
  { tag: 'gui-time-list', props: { label: 'At' } },
  {
    tag: 'gui-time-picker',
    props: { label: 'At' },
    form: { property: 'value', sample: '10:30:00' },
  },
  {
    tag: 'gui-toggle',
    props: { label: 'Notifications' },
    form: { property: 'value', sample: true },
  },
  // Its text is the app's children, and it stays hidden until it opens: tooltip.cy.ts checks it
  // open, with its target.
  {
    tag: 'gui-toaster',
    props: { id: 'contract-toaster', max: 5 },
    // axe reads the colours mid fade-in as too faint: wait until the toasts are opaque.
    ready: () =>
      cy
        .get('gui-toaster .gui-toast')
        .should('have.length', 5)
        .each((item) => cy.wrap(item).should('have.css', 'opacity', '1')),
    // Toasts of every variant, queued for it before it connects, so axe checks them open.
    setup: () => {
      for (const variant of ['default', 'info', 'success', 'warning', 'error'] as const) {
        toast({
          toaster: 'contract-toaster',
          variant,
          message: `A ${variant} toast`,
          action: variant === 'default' ? { label: 'Undo', onAction: () => undefined } : undefined,
        });
      }
    },
  },
  { tag: 'gui-tooltip', props: {}, hostRendersChildren: true },
];
