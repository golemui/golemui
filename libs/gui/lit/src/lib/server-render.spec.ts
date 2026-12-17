import {
  preloadFormWidgets,
  type FormInitConfig,
  type ValidatorFn,
  type WithWidget,
} from '@golemui/core';
import type { StandardSchemaV1 } from '@standard-schema/spec';
import { renderForm, renderTemplate } from '@golemui/lit/ssr';
import type { Type } from '@golemui/lit';
import { html } from 'lit';
import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import './components/form.element';
import { resumeFormConfig } from './ssr.fixture';
import { widgetLoaders } from './widget.loaders';

/**
 * Server-markup spec against the real widget set: the stub spec in the adapter
 * package proves the mechanism, this one proves the shipped elements render on the
 * server (host classes from connectedCallback, labels, values, no browser globals).
 */

const noopValidators: ValidatorFn<any> = () =>
  ({
    '~standard': {
      version: 1,
      vendor: 'golemui-ssr-spec',
      validate: (value: unknown) => ({ value }),
    },
  }) as StandardSchemaV1;

// The server renders the chart's box and caption, and never draws the chart.
let chartMounts = 0;
const chartRenderer = {
  mount: () => {
    chartMounts++;
    return { update: () => undefined, destroy: () => undefined };
  },
};

const config: FormInitConfig<Type<WithWidget>> = {
  formName: 'gui-lit-ssr-form',
  formDef: {
    form: {
      uid: 'root',
      kind: 'layout',
      type: 'grid',
      children: [
        { kind: 'input', type: 'textinput', path: 'firstName', label: 'First name' },
        { kind: 'input', type: 'textinput', path: 'lastName', label: 'Last name' },
        { kind: 'input', type: 'number', path: 'seats', label: 'Seats' },
        // The data values sit in the middle of each option list, so a render that marks the
        // last option or the last radio as selected is distinguishable from a correct one.
        {
          kind: 'input',
          type: 'select',
          path: 'plan',
          label: 'Plan',
          props: {
            options: [
              { value: 'free', label: 'Free' },
              { value: 'pro', label: 'Pro' },
              { value: 'enterprise', label: 'Enterprise' },
            ],
          },
        },
        {
          kind: 'input',
          type: 'radiogroup',
          path: 'size',
          label: 'Size',
          props: {
            options: [
              { value: 's', label: 'S' },
              { value: 'm', label: 'M' },
              { value: 'l', label: 'L' },
            ],
          },
        },
        { kind: 'input', type: 'checkbox', path: 'acceptTerms', label: 'I accept the terms' },
        {
          kind: 'input',
          type: 'checkboxGroup',
          path: 'extras',
          label: 'Extras',
          props: {
            options: [
              { value: 'wifi', label: 'Wi-Fi' },
              { value: 'parking', label: 'Parking' },
            ],
          },
        },
        {
          kind: 'input',
          type: 'rating',
          path: 'stay',
          label: 'Your stay',
          validator: { type: 'integer', maximum: 10 },
        },
        { kind: 'input', type: 'toggle', path: 'newsletter', label: 'Newsletter' },
        {
          kind: 'input',
          type: 'currency',
          path: 'budget',
          label: 'Budget',
          props: { currency: 'USD' },
        },
        { kind: 'input', type: 'slider', path: 'volume', label: 'Volume', props: { maximum: 10 } },
        {
          kind: 'input',
          type: 'rangeSlider',
          path: 'price',
          label: 'Price',
          props: { maximum: 500, step: 10 },
        },
        { kind: 'input', type: 'rangeDatePicker', path: 'trip', label: 'Trip' },
        {
          kind: 'input',
          type: 'rangeTimePicker',
          path: 'hours',
          label: 'Hours',
          props: { hourFormat: '24' },
        },
        {
          kind: 'input',
          type: 'otp',
          path: 'code',
          label: 'Sign-in code',
          props: { groups: [3, 3] },
        },
        { kind: 'action', type: 'button', label: 'Create account', action: 'submit' },
        {
          uid: 'termsLink',
          kind: 'action',
          type: 'link',
          label: 'Read the terms of {{ $form.firstName }}',
          props: { href: '/terms?lang={{ $form.firstName }}', target: '_blank' },
        },
        {
          uid: 'unsafeLink',
          kind: 'action',
          type: 'link',
          label: 'Unsafe',
          props: { href: 'javascript:alert(1)' },
        },
        {
          uid: 'moreActions',
          kind: 'action',
          type: 'menuButton',
          label: 'More',
          props: {
            items: [{ label: 'Save as draft', value: 'draft' }],
            tooltip: 'Other ways to save',
          },
        },
        {
          uid: 'shell',
          kind: 'layout',
          type: 'sidebar',
          props: { sideLabel: 'Account' },
          children: [
            {
              uid: 'shellNav',
              kind: 'action',
              type: 'menu',
              label: 'Account',
              props: { items: [{ label: 'Plans', value: 'plans' }] },
            },
            { uid: 'shellNotes', kind: 'input', type: 'textarea', path: 'notes', label: 'Notes' },
          ],
        },
        {
          uid: 'trail',
          kind: 'action',
          type: 'breadcrumb',
          props: {
            items: [
              { label: 'Plans', value: 'plans' },
              { label: 'Checkout', value: 'checkout' },
            ],
          },
        },
        {
          uid: 'account',
          kind: 'action',
          type: 'menu',
          label: 'Account',
          props: {
            orientation: 'horizontal',
            current: 'members',
            items: [
              { label: 'Billing', value: 'billing' },
              {
                label: 'Team',
                value: 'team',
                items: [
                  { label: 'Members', value: 'members' },
                  { label: 'Roles', value: 'roles', items: [{ label: 'Admins', value: 'admins' }] },
                ],
              },
            ],
          },
        },
        { uid: 'planBadge', kind: 'display', type: 'badge', props: { text: 'Pro', level: 'info' } },
        {
          uid: 'setup',
          kind: 'display',
          type: 'progress',
          props: { label: 'Setup', value: 60, showValue: true },
        },
        { uid: 'saving', kind: 'display', type: 'spinner', props: { label: 'Saving' } },
        {
          uid: 'planTitle',
          kind: 'display',
          type: 'typography',
          props: { text: 'Your plan', variant: 'h2' },
        },
        {
          uid: 'planImage',
          kind: 'display',
          type: 'image',
          props: { src: '/plan.png', alt: 'The pro plan', ratio: '16/9', caption: 'Pro' },
        },
        {
          uid: 'proPlan',
          kind: 'layout',
          type: 'card',
          props: {
            title: 'Pro',
            subtitle: 'For teams up to 20',
            headingLevel: 'h4',
            variant: 'elevated',
            media: 'proPlanMedia',
            body: 'proPlanBody',
            footer: 'proPlanChoose',
          },
          children: [
            {
              uid: 'proPlanChoose',
              kind: 'action',
              type: 'link',
              label: 'Choose Pro',
              props: { href: '/checkout?plan=pro', variant: 'button' },
            },
            {
              uid: 'proPlanMedia',
              kind: 'display',
              type: 'image',
              props: { src: '/pro.png', alt: 'Team working together' },
            },
            {
              uid: 'proPlanBody',
              kind: 'display',
              type: 'typography',
              props: { text: 'Unlimited forms.' },
            },
          ],
        },
        {
          uid: 'seats',
          kind: 'display',
          type: 'table',
          props: {
            caption: 'Plan seats',
            columns: [
              { key: 'name', label: 'Seat' },
              { key: 'cost', label: 'Cost', type: 'number' },
            ],
            rows: [{ name: 'Ada', cost: 1200 }],
          },
        },
        {
          uid: 'seatsChart',
          kind: 'display',
          type: 'chart',
          on: { click: 'pickSeat' },
          props: {
            chartType: 'bar',
            caption: 'Seats by plan',
            ratio: '4/3',
            rows: [{ plan: 'Pro', seats: 3 }],
            x: 'plan',
            series: [{ key: 'seats', name: 'Seats' }],
          },
        },
      ],
    },
  },
  widgetLoaders,
  dependencies: { charts: chartRenderer },
  data: {
    firstName: 'Ada',
    code: '123',
    lastName: 'Lovelace',
    seats: 3,
    plan: 'pro',
    size: 'm',
    acceptTerms: false,
    newsletter: false,
    budget: 1234.5,
    volume: 7,
    price: { start: 100, end: 300 },
    trip: { start: '2026-03-02', end: '2026-03-06' },
    hours: { start: '09:00:00', end: '17:30:00' },
    extras: ['parking'],
    stay: 8,
  },
};

describe('server rendering the gui widget set in plain node', () => {
  let markup = '';

  beforeAll(async () => {
    await preloadFormWidgets({ widgetLoaders });
    markup = await renderForm({ config, validators: noopValidators });
  });

  it('renders the form with its host class and name', () => {
    expect(markup).toMatch(/<gui-core-form[^>]*class="[^"]*gui-form/);
    expect(markup).toMatch(/<form[^>]*id="gui-lit-ssr-form"/);
    expect(markup).not.toContain('Loading form...');
  });

  it('renders the widget elements with their host classes', () => {
    expect(markup).toMatch(/<gui-grid-layout[^>]*class="[^"]*gui-field/);
    expect(markup).toMatch(/<gui-textinput-input[^>]*class="[^"]*gui-textinput[^"]*gui-field/);
    expect(markup).toMatch(/<gui-button-interactive[^>]*class="[^"]*gui-button[^"]*gui-field/);
    expect(markup).toMatch(
      /<gui-menu-button-interactive[^>]*class="[^"]*gui-menu-button[^"]*gui-field/,
    );
  });

  it('renders a link widget as a link to its interpolated href, and an unsafe one as text', () => {
    expect(markup).toMatch(/<gui-link-interactive[^>]*class="[^"]*gui-link[^"]*gui-field/);
    expect(markup).toMatch(
      /<a[^>]*id="gui-lit-ssr-form-termsLink"[^>]*href="\/terms\?lang=[^"]*"[^>]*target="_blank"[^>]*rel="noopener noreferrer"/,
    );
    expect(markup).toMatch(
      /<span\s+id="gui-lit-ssr-form-unsafeLink"\s+class="gui-link gui-link--inert"[^>]*>\s*<span>Unsafe<\/span>\s*<\/span\s*>/,
    );
    expect(markup).not.toContain('javascript:');
  });

  it("renders a menu button's tooltip, which its button names as its description", () => {
    expect(markup).toMatch(
      /<button[^>]*id="gui-lit-ssr-form-moreActions"[^>]*aria-describedby="gui-lit-ssr-form-moreActions_tooltip"/,
    );
    const tooltip = markup.match(/<gui-tooltip[^>]*>[^<]*/)?.[0] ?? '';
    expect(tooltip).toContain('id="gui-lit-ssr-form-moreActions_tooltip"');
    expect(tooltip).toContain('role="tooltip"');
    expect(tooltip).toContain('popover="manual"');
    expect(tooltip).toContain('for="gui-lit-ssr-form-moreActions"');
    expect(tooltip).toMatch(/>Other ways to save$/);
  });

  it('renders a sidebar with its side child once, as the side region the toggle opens', () => {
    expect(markup).toMatch(/<gui-sidebar-layout[^>]*class="[^"]*gui-sidebar[^"]*gui-field/);
    expect(markup).toMatch(
      /<aside[^>]*class="gui-sidebar__side"[^>]*id="gui-lit-ssr-form-shell_side"[^>]*popover[^>]*aria-label="Account"/,
    );
    expect(markup).toMatch(/popovertarget="gui-lit-ssr-form-shell_side"/);
    expect(markup.match(/<nav[^>]*id="gui-lit-ssr-form-shellNav"/g)).toHaveLength(1);
    const ids = Array.from(markup.matchAll(/\sid="([^"]+)"/g), (match) => match[1]);
    expect(ids.filter((id, index) => ids.indexOf(id) !== index)).toEqual([]);
  });

  it('renders a breadcrumb trail and a menu, with their state and nothing the elements add', () => {
    expect(markup).toMatch(
      /<gui-breadcrumb-interactive[^>]*class="[^"]*gui-breadcrumb[^"]*gui-field/,
    );
    expect(markup).toMatch(
      /<nav[^>]*id="gui-lit-ssr-form-trail"[^>]*aria-label="Breadcrumb"[^>]*>\s*<ol>/,
    );
    expect(markup).toMatch(/<span[^>]*aria-current="page"[^>]*>(<!--[^>]*-->)*Checkout/);

    expect(markup).toMatch(/<gui-menu-interactive[^>]*class="[^"]*gui-menu[^"]*gui-field/);
    expect(markup).toMatch(/<gui-menu[^>-]*orientation="horizontal"/);
    expect(markup).toMatch(/<nav[^>]*id="gui-lit-ssr-form-account"[^>]*aria-label="Account"/);
    // The first-level group is a closed dropdown; the group inside it, closed in place.
    expect(markup).toMatch(/popovertarget="gui-lit-ssr-form-account_group_team"/);
    expect(markup).toMatch(/<ul[^>]*id="gui-lit-ssr-form-account_group_team"[^>]*popover/);
    expect(markup).toMatch(
      /aria-expanded="false"[^>]*aria-controls="gui-lit-ssr-form-account_group_roles"/,
    );
    expect(markup).toMatch(/<ul[^>]*id="gui-lit-ssr-form-account_group_roles"[^>]*hidden/);
    expect(markup).toMatch(/value="members"[^>]*aria-current="page"/);
  });

  it('renders the badge, the progress bar and the spinner with their content', () => {
    expect(markup).toMatch(/<gui-badge-display[^>]*class="[^"]*gui-badge[^"]*gui-field/);
    expect(markup).toMatch(
      /<gui-badge[^>]*id="gui-lit-ssr-form-planBadge"[^>]*variant="info"[^>]*>\s*(<!--[^>]*-->)*Pro/,
    );
    expect(markup).toMatch(
      /<progress[^>]*id="gui-lit-ssr-form-setup"[^>]*max="100"[^>]*value="60"/,
    );
    expect(markup).toContain('Setup');
    expect(markup).toMatch(/<gui-spinner[^>]*id="gui-lit-ssr-form-saving"/);
    expect(markup).toMatch(/role="status"[^>]*>(<!--[^>]*-->)*Saving/);
  });

  it('renders typography on the tag of its variant, and an image in a figure', () => {
    expect(markup).toMatch(
      /<h2[^>]*id="gui-lit-ssr-form-planTitle"[^>]*class="gui-typography gui-typography--h2"[^>]*>(<!--[^>]*-->)*Your plan/,
    );
    expect(markup).toMatch(
      /<figure[^>]*id="gui-lit-ssr-form-planImage"[^>]*class="gui-image gui-image--ratio-16-9"/,
    );
    expect(markup).toMatch(/<img[^>]*src="\/plan.png"[^>]*alt="The pro plan"[^>]*loading="lazy"/);
    expect(markup).toMatch(/<figcaption>(<!--[^>]*-->)*Pro/);
  });

  it('renders a card with its regions in order, whatever the order of its children', () => {
    expect(markup).toMatch(/<gui-card-layout[^>]*class="[^"]*gui-card-field[^"]*gui-field/);
    const card = markup.slice(markup.indexOf('id="gui-lit-ssr-form-proPlan"') - 5);
    expect(card).toMatch(
      /^<div\s+id="gui-lit-ssr-form-proPlan"\s+class="gui-card gui-card--elevated"/,
    );
    const parts = ['media', 'header', 'body', 'footer'].map((part) =>
      card.indexOf(`class="gui-card__${part}"`),
    );
    expect(parts.every((index) => index > 0)).toBe(true);
    expect([...parts].sort((a, b) => a - b)).toEqual(parts);
    expect(card).toMatch(/<h4[^>]*class="gui-card__title"[^>]*>(<!--[^>]*-->)*Pro<\/h4>/);
    expect(card).toMatch(
      /<p[^>]*class="gui-card__subtitle"[^>]*>(<!--[^>]*-->)*For teams up to 20/,
    );
    expect(card.slice(parts[0], parts[1])).toContain('alt="Team working together"');
    expect(card.slice(parts[3])).toMatch(/<a[^>]*href="\/checkout\?plan=pro"/);
  });

  it('renders a table widget as a native table in gui-table, its cells formatted', () => {
    expect(markup).toMatch(/<gui-table-display[^>]*class="[^"]*gui-table[^"]*gui-field/);
    expect(markup).toMatch(/<gui-table[^>]*id="gui-lit-ssr-form-seats"/);
    expect(markup).toMatch(/<caption>\s*(<!--[^>]*-->)*\s*Plan seats/);
    expect(markup).toMatch(
      /<th scope="col"[^>]*class="gui-table__cell--end"[^>]*>\s*(<!--[^>]*-->)*\s*Cost/,
    );
    expect(markup).toMatch(/<td[^>]*class="gui-table__cell--end"[^>]*>\s*(<!--[^>]*-->)*\s*1,200/);
  });

  it('renders the box and the caption of a chart widget, and never draws the chart', () => {
    expect(markup).toMatch(/<gui-chart-display[^>]*class="[^"]*gui-chart-field[^"]*gui-field/);
    const chart = markup.slice(markup.indexOf('id="gui-lit-ssr-form-seatsChart"') - 8);
    expect(chart).toMatch(
      /^<figure\s+id="gui-lit-ssr-form-seatsChart"\s+class="\s*gui-chart gui-chart--ratio-4-3\s*"/,
    );
    expect(chart).toMatch(/^[^]*?<div class="gui-chart__plot"><\/div>/);
    expect(chart).toMatch(/<figcaption[^>]*>(<!--[^>]*-->)*Seats by plan/);
    expect(chart.slice(0, chart.indexOf('</figure>'))).not.toContain('gui-chart__message');
    expect(chartMounts).toBe(0);
  });

  it('renders labels, values and the layout structure', () => {
    expect(markup).toContain('First name');
    expect(markup).toMatch(/<input[^>]*id="gui-lit-ssr-form-firstName-textinput"[^>]*value="Ada"/);
    expect(markup).toMatch(
      /<input[^>]*id="gui-lit-ssr-form-lastName-textinput"[^>]*value="Lovelace"/,
    );
    expect(markup).toContain('Create account');
    expect(markup).toMatch(
      /<button[^>]*id="gui-lit-ssr-form-moreActions"[^>]*popovertarget="gui-lit-ssr-form-moreActions_menu"/,
    );
    expect(markup).toMatch(/<div[^>]*id="gui-lit-ssr-form-moreActions_menu"[^>]*popover/);
    expect(markup).toContain('Save as draft');
    expect(markup).toMatch(/<div[^>]*class="gui-grid"/);
    expect(markup).toMatch(/<div[^>]*class="gui-grid__cell"/);
  });

  it('renders the number widget, which reads the DOM in render()', () => {
    // It looks the input up with querySelector to measure it, which the element shim on
    // the server does not implement.
    expect(markup).toMatch(/<gui-number-input[^>]*class="[^"]*gui-number[^"]*gui-field/);
    expect(markup).toContain('Seats');
    expect(markup).toMatch(/<input[^>]*type="number"[^>]*id="gui-lit-ssr-form-seats-number"/);
  });

  it('renders the slider widgets with their values in their range inputs and labels', () => {
    expect(markup).toMatch(/<gui-slider-input[^>]*class="[^"]*gui-slider[^"]*gui-field/);
    expect(markup).toMatch(
      /<input[^>]*type="range"[^>]*id="gui-lit-ssr-form-volume-slider"[^>]*value="7"/,
    );
    expect(markup).toMatch(
      /<gui-range-slider-input[^>]*class="[^"]*gui-range-slider[^"]*gui-field/,
    );
    expect(markup).toMatch(
      /<input[^>]*type="range"[^>]*id="gui-lit-ssr-form-price-rangeSlider_start"[^>]*value="100"/,
    );
    expect(markup).toMatch(
      /<input[^>]*type="range"[^>]*id="gui-lit-ssr-form-price-rangeSlider_end"[^>]*value="300"/,
    );
    expect(markup).toMatch(
      /class="gui-slider__value"[^>]*>(<!--[^>]*-->)*7(<!--[^>]*-->)*<\/output>/,
    );
    expect(markup).toMatch(/class="gui-slider__value"[^>]*>(<!--[^>]*-->)*100 – 300/);
  });

  it('renders the range date picker with both dates in its parts', () => {
    expect(markup).toMatch(
      /<gui-range-date-picker-input[^>]*class="[^"]*gui-range-date-picker[^"]*gui-field/,
    );
    expect(markup).toMatch(/data-type="day"\s+data-group="start"[^>]*value="02"/);
    expect(markup).toMatch(/data-type="day"\s+data-group="end"[^>]*value="06"/);
  });

  it('renders the range time picker with both times in its parts', () => {
    expect(markup).toMatch(
      /<gui-range-time-picker-input[^>]*class="[^"]*gui-range-time-picker[^"]*gui-field/,
    );
    expect(markup).toMatch(/data-type="hour"\s+data-group="end"[^>]*value="17"/);
  });

  it('renders the checkbox group with its values checked, and the rating with its stars', () => {
    expect(markup).toMatch(
      /<gui-checkbox-group-input[^>]*class="[^"]*gui-checkbox-group[^"]*gui-field/,
    );
    expect(markup).toMatch(
      /<input[^>]*type="checkbox"[^>]*id="gui-lit-ssr-form-extras-checkboxGroup_1"[^>]*value="parking"[^>]*checked/,
    );
    expect(markup).not.toMatch(
      /<input[^>]*id="gui-lit-ssr-form-extras-checkboxGroup_0"[^>]*checked/,
    );
    expect(markup).toMatch(/<gui-rating-input[^>]*class="[^"]*gui-rating[^"]*gui-field/);
    // Ten stars, from the validator's maximum, the first eight filled.
    expect(markup).toMatch(/<input[^>]*type="radio"[^>]*id="gui-lit-ssr-form-stay-rating_10"/);
    expect(markup).toMatch(
      /<input[^>]*type="radio"[^>]*id="gui-lit-ssr-form-stay-rating_8"[^>]*checked/,
    );
    expect(markup.match(/gui-rating__star gui-rating__star--filled/g)).toHaveLength(8);
  });

  it('renders the otp widget with its digits in its boxes and its input', () => {
    expect(markup).toMatch(/<gui-otp-input[^>]*class="[^"]*gui-otp[^"]*gui-field/);
    expect(markup).toMatch(
      /<input[^>]*id="gui-lit-ssr-form-code-otp"[^>]*autocomplete="one-time-code"/,
    );
    expect(markup).toMatch(/<input[^>]*id="gui-lit-ssr-form-code-otp"[^>]*value="123"/);
    expect(markup.match(/gui-otp__box--filled/g)).toHaveLength(3);
    expect(markup).toContain('class="gui-otp__separator"');
  });

  it('renders the currency widget, which reads its own children in willUpdate()', () => {
    // It formats the value unless its own input has focus, so it calls querySelector on the
    // element itself. Without the element shim the server render throws here.
    expect(markup).toMatch(/<gui-currency-input[^>]*class="[^"]*gui-currency[^"]*gui-field/);
    expect(markup).toContain('Budget');
    expect(markup).toMatch(/<input[^>]*type="number"[^>]*id="gui-lit-ssr-form-budget-currency"/);
    expect(markup).toContain('$1,234.50');
  });

  // @lit-labs/ssr serializes a false `.selected` or `.checked` property as `name="false"`,
  // and HTML reads any present boolean attribute as true. renderTemplate removes those.
  it('renders exactly one selected option and no false-valued selected attribute', () => {
    expect(markup).not.toMatch(/\sselected="false"/);
    const selectedOptions = markup.match(/<option[^>]*\sselected=[^>]*>/g) ?? [];
    expect(selectedOptions).toHaveLength(1);
    expect(selectedOptions[0]).toMatch(/value="pro"/);
  });

  it('renders the unchecked checkbox, toggle and radios without a checked attribute', () => {
    expect(markup).not.toMatch(/\schecked="false"/);
    expect(markup).toMatch(
      /<input[^>]*type="checkbox"[^>]*id="gui-lit-ssr-form-acceptTerms-checkbox"/,
    );
    expect(markup).not.toMatch(
      /<input[^>]*id="gui-lit-ssr-form-acceptTerms-checkbox"[^>]*\schecked=/,
    );
    expect(markup).not.toMatch(/<input[^>]*id="gui-lit-ssr-form-newsletter-toggle"[^>]*\schecked=/);
    // The radio group's: the rating's stars are radios too.
    const checkedRadios = (
      markup.match(/<input[^>]*type="radio"[^>]*\schecked=[^>]*>/g) ?? []
    ).filter((radio) => !radio.includes('-rating_'));
    expect(checkedRadios).toHaveLength(1);
    expect(checkedRadios[0]).toMatch(/value="m"/);
  });

  it('emits inert light DOM: defer-hydration everywhere, no shadow root wrappers', () => {
    expect(markup).toMatch(/<gui-core-form[^>]*defer-hydration/);
    expect(markup).toMatch(/<gui-textinput-input[^>]*defer-hydration/);
    expect(markup).not.toContain('<template');
    expect(markup).not.toContain('lit-part');
  });

  it('is deterministic across renders', async () => {
    const second = await renderForm({ config, validators: noopValidators });
    expect(second).toBe(markup);
  });
});

describe('server rendering the fields inside a tabs layout', () => {
  // gui-tabs and its parts are not LitElements, so the server renders their tags only: the
  // fields in a panel still reach the form context through the tabs layout element.
  const tabsConfig: FormInitConfig<Type<WithWidget>> = {
    formName: 'gui-lit-ssr-tabs',
    formDef: {
      form: {
        uid: 'root',
        kind: 'layout',
        type: 'tabs',
        props: {
          tabs: [
            { label: 'Personal', uid: 'personal' },
            { label: 'Company', uid: 'company' },
          ],
        },
        children: [
          {
            uid: 'personal',
            kind: 'layout',
            type: 'grid',
            children: [
              { kind: 'input', type: 'textinput', path: 'firstName', label: 'First name' },
            ],
          },
          {
            uid: 'company',
            kind: 'layout',
            type: 'grid',
            children: [{ kind: 'input', type: 'textinput', path: 'company', label: 'Company' }],
          },
        ],
      },
    },
    widgetLoaders,
    data: { firstName: 'Ada', company: 'Analytical Engines' },
  };

  it('renders the fields of every panel with their values', async () => {
    await preloadFormWidgets({ widgetLoaders });
    const markup = await renderForm({ config: tabsConfig, validators: noopValidators });
    expect(markup).toMatch(/<gui-tab-panel[^>]*>/);
    expect(markup).toMatch(/<input[^>]*id="gui-lit-ssr-tabs-firstName-textinput"[^>]*value="Ada"/);
    expect(markup).toMatch(
      /<input[^>]*id="gui-lit-ssr-tabs-company-textinput"[^>]*value="Analytical Engines"/,
    );
  });
});

describe('server rendering the gui-form element', () => {
  let markup = '';

  beforeAll(async () => {
    await preloadFormWidgets({ widgetLoaders });
    markup = await renderTemplate(html`<gui-form .config=${resumeFormConfig}></gui-form>`);
  });

  // The resume spec loads this file into a DOM. Run vitest with `-u` to update it. The file has
  // no trailing spaces and ends with a newline, as an editor saves it (.editorconfig).
  it('matches the golden markup the resume spec loads', async () => {
    await expect(`${markup.replace(/[ \t]+$/gm, '')}\n`).toMatchFileSnapshot(
      join(__dirname, 'goldens/resume-form.html'),
    );
  });

  it('renders the widgets with their values inside the inert gui-form', () => {
    expect(markup).toMatch(/<gui-form[^>]*defer-hydration/);
    expect(markup).toMatch(/<gui-core-form[^>]*defer-hydration/);
    expect(markup).toMatch(
      /<input[^>]*id="gui-lit-resume-form-firstName-textinput"[^>]*value="Ada"/,
    );
    expect(markup).toMatch(/<input[^>]*type="number"[^>]*id="gui-lit-resume-form-seats-number"/);
    expect(markup).toMatch(
      /<input[^>]*type="checkbox"[^>]*id="gui-lit-resume-form-acceptTerms-checkbox"[^>]*checked/,
    );
    expect(markup).toContain('Send');
  });
});
