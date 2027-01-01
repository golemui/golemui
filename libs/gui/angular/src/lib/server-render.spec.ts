// @vitest-environment node
import { Component } from '@angular/core';
import {
  type BootstrapContext,
  bootstrapApplication,
  provideClientHydration,
} from '@angular/platform-browser';
import { provideServerRendering, renderApplication } from '@angular/platform-server';
import { preloadFormWidgets } from '@golemui/core';
import type { GuiFormInitConfig } from '@golemui/gui-shared';
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { beforeAll, describe, expect, it } from 'vitest';
import { FormComponent } from './components/form/form.component';
import { widgetLoaders } from './widget.loaders';

/**
 * Server-markup spec against the real widget set: the stub spec in the adapter package
 * proves the mechanism, this one proves the shipped components render on the server. The
 * tabs layout is native Angular and reaches browser APIs from both server-executed
 * lifecycle hooks, so this spec fails if either platform guard is removed.
 */

// Dev-mode style handling reads the global document for the base href, so the render
// needs a stub with an empty head. It must not exist while the lit modules load: their
// node builds use the browser code path when a document global is present.
function installDocumentStub() {
  (globalThis as { document?: unknown }).document ??= {
    head: { querySelector: () => null },
    baseURI: 'http://localhost/',
  };
}

const config: GuiFormInitConfig = {
  formName: 'gui-angular-ssr-form',
  formDef: {
    form: {
      uid: 'root',
      kind: 'layout',
      type: 'tabs',
      props: {
        defaultOpen: 'tab1',
        tabs: [
          { uid: 'tab1', label: 'Account' },
          { uid: 'tab2', label: 'Details' },
        ],
      },
      children: [
        {
          uid: 'tab1',
          kind: 'layout',
          type: 'grid',
          children: [
            { kind: 'input', type: 'textinput', path: 'firstName', label: 'First name' },
            {
              uid: 'deleteAccount',
              kind: 'action',
              type: 'button',
              props: { icon: 'delete', ariaLabel: 'Delete', tooltip: 'Deletes the account' },
            },
            // The upload widgets and the chart read their service on their first update, so they
            // must stay inert until the client has bound `dependencies` (see the defer-hydration
            // test).
            { kind: 'input', type: 'fileUpload', path: 'avatar', label: 'Avatar' },
            { kind: 'input', type: 'multiFileUpload', path: 'documents', label: 'Documents' },
            {
              uid: 'seatsChart',
              kind: 'display',
              type: 'chart',
              props: {
                chartType: 'bar',
                caption: 'Seats by plan',
                rows: [{ plan: 'Pro', seats: 3 }],
                x: 'plan',
                series: [{ key: 'seats', name: 'Seats' }],
              },
            },
            {
              kind: 'input',
              type: 'repeater',
              path: 'team',
              label: 'Team',
              props: {
                template: {
                  kind: 'layout',
                  type: 'grid',
                  children: [
                    { kind: 'input', type: 'textinput', path: 'team.items.name', label: 'Name' },
                  ],
                },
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
                {
                  uid: 'shellNotes',
                  kind: 'input',
                  type: 'textarea',
                  path: 'notes',
                  label: 'Notes',
                },
              ],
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
                body: 'proPlanBody',
                footer: 'proPlanChoose',
              },
              children: [
                { uid: 'proPlanChoose', kind: 'action', type: 'button', label: 'Choose Pro' },
                {
                  uid: 'proPlanBody',
                  kind: 'display',
                  type: 'typography',
                  props: { text: 'Unlimited forms.' },
                },
              ],
            },
          ],
        },
        { uid: 'tab2', kind: 'input', type: 'textinput', path: 'lastName', label: 'Last name' },
      ],
    },
  },
  data: {
    firstName: 'Ada',
    lastName: 'Lovelace',
    team: [{ name: 'Grace' }, { name: 'Alan' }],
  },
};

@Component({
  standalone: true,
  selector: 'gui-ssr-host',
  imports: [FormComponent],
  template: `<gui-form [config]="config" />`,
})
class SsrHostComponent {
  config = config;
}

const hostDocument = '<html><head></head><body><gui-ssr-host></gui-ssr-host></body></html>';

// The providers are built inside the bootstrap callback: provideServerRendering sets the
// global server-mode flag at call time, and destroying the platform clears the flag only
// when the flag was set after the platform was created.
const renderForm = () =>
  renderApplication(
    (context: BootstrapContext) =>
      bootstrapApplication(
        SsrHostComponent,
        { providers: [provideServerRendering(), provideClientHydration()] },
        context,
      ),
    { document: hostDocument },
  );

describe('server rendering the gui widget set in plain node', () => {
  let markup = '';

  beforeAll(async () => {
    await preloadFormWidgets({ widgetLoaders });
    installDocumentStub();
    markup = await renderForm();
  }, 30_000);

  it('renders the form with its name and no placeholder or error text', () => {
    expect(markup).toMatch(/<form [^>]*id="gui-angular-ssr-form"/);
    expect(markup).not.toContain('Loading form...');
    expect(markup).not.toContain('gui-form-health-error');
  });

  it('renders the tabs layout, whose browser API usage is platform-guarded', () => {
    expect(markup).toMatch(/<gui-tabs-layout[^>]*class="[^"]*gui-tabs/);
    expect(markup).toContain('Account');
    expect(markup).toContain('Details');
  });

  it('renders a sidebar with its side child once, as the side region the toggle opens', () => {
    expect(markup).toMatch(/<gui-sidebar-layout[^>]*class="[^"]*gui-sidebar/);
    const aside = markup.match(/<aside[^>]*>/)?.[0] ?? '';
    expect(aside).toContain('id="gui-angular-ssr-form-shell_side"');
    expect(aside).toMatch(/\spopover[=\s>]/);
    expect(markup).toMatch(/popovertarget="gui-angular-ssr-form-shell_side"/);
    expect(markup.match(/<nav[^>]*id="gui-angular-ssr-form-shellNav"/g)).toHaveLength(1);
    const ids = Array.from(markup.matchAll(/\sid="([^"]+)"/g), (match) => match[1]);
    expect(ids.filter((id, index) => ids.indexOf(id) !== index)).toEqual([]);
  });

  it('renders a card with its regions in order, whatever the order of its children', () => {
    expect(markup).toMatch(/<gui-card-layout[^>]*class="[^"]*gui-card-field[^"]*gui-field/);
    const start = markup.search(/<div[^>]*id="gui-angular-ssr-form-proPlan"/);
    expect(start).toBeGreaterThan(0);
    const card = markup.slice(start, markup.indexOf('</gui-card-layout>', start));
    expect(card).toMatch(/^<div[^>]*class="gui-card gui-card--elevated"/);
    const parts = ['header', 'body', 'footer'].map((part) =>
      card.indexOf(`class="gui-card__${part}"`),
    );
    expect(parts.every((index) => index > 0)).toBe(true);
    expect([...parts].sort((a, b) => a - b)).toEqual(parts);
    expect(card).not.toContain('gui-card__media');
    expect(card).toMatch(/<h4[^>]*class="gui-card__title"[^>]*>\s*Pro\s*<\/h4>/);
    expect(card).toMatch(/<p[^>]*class="gui-card__subtitle"[^>]*>\s*For teams up to 20\s*<\/p>/);
    expect(card.slice(parts[2])).toContain('id="host-gui-angular-ssr-form-proPlanChoose"');
  });

  it("renders a button's tooltip, which its button names as its description", () => {
    expect(markup).toMatch(
      /<gui-button[^>]*aria-describedby="gui-angular-ssr-form-deleteAccount_tooltip"/,
    );
    const tooltip = markup.match(/<gui-tooltip[^>]*>[^<]*/)?.[0] ?? '';
    expect(tooltip).toContain('id="gui-angular-ssr-form-deleteAccount_tooltip"');
    expect(tooltip).toContain('role="tooltip"');
    expect(tooltip).toContain('popover="manual"');
    expect(tooltip).toContain('for="gui-angular-ssr-form-deleteAccount"');
    expect(tooltip).toMatch(/>\s*Deletes the account/);
  });

  it('renders a repeater with one card for each row', () => {
    expect(markup.match(/<div class="gui-repeater__card"/g)).toHaveLength(2);
  });

  it('keeps the custom elements inert until the client removes the attribute', () => {
    expect(markup).toMatch(/<gui-textinput[^>]*defer-hydration=""/);
    expect(markup).toMatch(/<gui-file-upload[^>]*defer-hydration=""/);
    expect(markup).toMatch(/<gui-multi-file-upload[^>]*defer-hydration=""/);
    expect(markup).toMatch(/<gui-chart-display[^>]*class="[^"]*gui-chart-field[^"]*gui-field/);
    expect(markup).toMatch(/<gui-chart[^->][^>]*defer-hydration=""/);
  });

  it('marks every custom element this fixture renders', () => {
    // Angular hosts wrap each widget as gui-<type>-{control,interactive,display,layout}; the
    // form shell has its own hosts. Everything else with a gui- prefix is a lit element that
    // would upgrade before its bindings arrive if the attribute were missing.
    const hostTags = new Set([
      'gui-ssr-host',
      'gui-form',
      'gui-widget-set-form',
      'gui-core-form',
      'gui-default-form-health-boundary',
    ]);
    const customElements = [...markup.matchAll(/<(gui-[a-z-]+)([^>]*)>/g)].filter(
      ([, tag]) => !hostTags.has(tag) && !/-(control|interactive|display|layout)$/.test(tag),
    );

    expect(customElements.map(([, tag]) => tag)).toEqual(
      expect.arrayContaining([
        'gui-textinput',
        'gui-file-upload',
        'gui-multi-file-upload',
        'gui-chart',
      ]),
    );
    for (const [, tag, attributes] of customElements) {
      expect(attributes, tag).toContain('defer-hydration=""');
    }
  });

  it('binds defer-hydration on every lit element in every component template', () => {
    // The rendered markup contains only the widgets this fixture declares, so the test above
    // cannot check a template the fixture never renders. This one reads the template sources.
    const templateDirectory = join(dirname(fileURLToPath(import.meta.url)), 'components');
    // The dialogs of a running app are never in a server render.
    const templates = readdirSync(templateDirectory, { encoding: 'utf8', recursive: true }).filter(
      (file) => file.endsWith('.html') && !/app-(leave-)?dialog\.component\.html$/.test(file),
    );
    // These are angular component selectors, not lit elements.
    const angularSelectors = new Set(['gui-widget-set-form', 'gui-widget-set-app']);
    const litElements = templates.flatMap((file) => {
      const template = readFileSync(join(templateDirectory, file), 'utf8');
      return [...template.matchAll(/<(gui-[a-z0-9-]+)([^>]*)>/g)]
        .filter(([, tag]) => !angularSelectors.has(tag))
        .map(([, tag, attributes]) => ({
          file,
          tag,
          bindsDeferHydration: attributes.includes('[attr.defer-hydration]'),
        }));
    });

    // A wrong directory would leave the assertion below with nothing to check.
    expect(litElements.length).toBeGreaterThan(30);
    expect(litElements.filter((element) => !element.bindsDeferHydration)).toEqual([]);
  });

  it('is deterministic across renders', async () => {
    const second = await renderForm();

    expect(second).toBe(markup);
  });
});
