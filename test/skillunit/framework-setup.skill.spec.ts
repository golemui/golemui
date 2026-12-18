import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { type ComponentProps } from 'react';
import { html } from 'lit';
import { createSSRApp, h } from 'vue';
import { renderToString as renderVueToString } from 'vue/server-renderer';
import { expect } from 'vitest';
import { key, unit } from 'skillunit/vitest';
import { preloadFormWidgets, type FormInitConfig, type FormSubmitEvent } from '@golemui/core';
import { type FormComponent as AngularFormComponent } from '@golemui/gui-angular';
import { widgetLoaders, type FormElement as LitFormElement } from '@golemui/gui-lit';
import { type GuiForm } from '@golemui/gui-react';
import { type GuiFormHandle } from '@golemui/gui-vue';
import { initValidators } from '@golemui/gui-validators';
import { renderForm, renderTemplate } from '@golemui/lit/ssr';
import { type FormComponentHandle } from '@golemui/react';
import { FormComponent as VueFormComponent } from '@golemui/vue';
import {
  CORE_CODES_BELOW,
  REPO_ROOT,
  checkSetHealthFreezes,
  importedGolemuiPackages,
  markdownTable,
  readComponentSelector,
  readExample,
  readFormStylesheets,
  readExportedNames,
  readJson,
  readSubmitEvents,
  readSafeDefineTags,
} from './helpers';

// The units of skills/golemui/references/framework-setup.md that the other spec files do not hold.

interface PackageJson {
  name: string;
  peerDependencies?: Record<string, string>;
  peerDependenciesMeta?: Record<string, { optional?: boolean }>;
}

// ---------------------------------------------------------------------------
// Install: the packages of each framework, from the peers of its gui-* package
// ---------------------------------------------------------------------------
const GUI_PACKAGES = [
  { comment: 'React', folder: 'libs/gui/react' },
  { comment: 'Angular', folder: 'libs/gui/angular' },
  { comment: 'Vue', folder: 'libs/gui/vue' },
  { comment: 'Lit AND vanilla JS (web component)', folder: 'libs/gui/lit' },
];

/** The packages to install for one framework: its gui-* package and the @golemui packages it needs. */
function packagesToInstall(folder: string): string[] {
  const gui = readJson<PackageJson>(`${folder}/package.json`);
  const peers = Object.keys(gui.peerDependencies ?? {}).filter((name) =>
    name.startsWith('@golemui/'),
  );
  // The order of the skill: the core, the adapter of the framework, the gui-* package, then the
  // packages of the widgets.
  const core = '@golemui/core';
  const adapter = peers.find((name) => !name.startsWith('@golemui/gui-') && name !== core);
  expect(peers).toContain(core);
  expect(adapter).toBeDefined();
  const widgets = peers.filter((name) => name !== core && name !== adapter).sort();
  return [core, adapter as string, gui.name, ...widgets];
}

const LIT_SSR = '@lit-labs/ssr';
const installs = GUI_PACKAGES.map(({ folder }) => packagesToInstall(folder));
const PACKAGE_COUNT = installs[0].length;
const litPackage = readJson<PackageJson>('libs/lit/package.json');
const LIT_SSR_RANGE = litPackage.peerDependencies?.[LIT_SSR] ?? '';
// The minimum of the range, as a number: `^4.1.0` gives 4.1, the number its text shows.
const LIT_SSR_MINIMUM = Number(/\d+\.\d+/.exec(LIT_SSR_RANGE)?.[0]);

unit(
  'framework-setup-install',
  {
    target: './skills/golemui/references/framework-setup.md',
    values: { packages: PACKAGE_COUNT, 'lit-ssr': LIT_SSR_MINIMUM },
  },
  (u) => {
    // Each framework installs as many packages, and the same packages of the widgets.
    for (const install of installs) {
      expect(install).toHaveLength(PACKAGE_COUNT);
      expect(install.slice(3)).toEqual(installs[0].slice(3));
    }
    // The packages are released together: nx release versions them as one group.
    const nx = readJson<{ release?: { projectsRelationship?: string } }>('nx.json');
    expect(nx.release?.projectsRelationship ?? 'fixed').toBe('fixed');
    // Lit server rendering needs an optional peer of @golemui/lit.
    expect(litPackage.peerDependenciesMeta?.[LIT_SSR]?.optional).toBe(true);
    expect(LIT_SSR_RANGE).toMatch(/^\^\d+\.\d+\.\d+$/);

    const lines = GUI_PACKAGES.flatMap(({ comment }, index) => [
      `# ${comment}`,
      `npm i ${installs[index].join(' ')}`,
    ]);
    const minimum = LIT_SSR_RANGE.slice(1);
    u.markdown(
      [
        `## Install (${PACKAGE_COUNT} packages, versions in lockstep)`,
        '',
        '```bash',
        ...lines,
        `# Lit server rendering (Astro, plain Node) additionally needs the optional peer, ${minimum} or later:`,
        `npm i ${LIT_SSR}@${LIT_SSR_RANGE}`,
        '```',
      ].join('\n'),
    );
  },
);

// ---------------------------------------------------------------------------
// The submit wiring of each framework: its component and its submit event
// ---------------------------------------------------------------------------
unit(
  'framework-setup-submit-wiring',
  { target: './skills/golemui/references/framework-setup.md' },
  (u) => {
    const events = readSubmitEvents();
    const data = key<FormSubmitEvent>('data');

    // The component of each framework, exported by its gui-* package.
    const reactName = 'GuiForm';
    const angularName = 'FormComponent';
    const vueName = 'GuiForm';
    expect(readExportedNames('libs/gui/react/src/index.ts')).toContain(reactName);
    expect(readExportedNames('libs/gui/angular/src/index.ts')).toContain(angularName);
    expect(readExportedNames('libs/gui/vue/src/index.ts')).toContain(vueName);
    const angularTag = readComponentSelector(
      'libs/gui/angular/src/lib/components/form/form.component.ts',
      angularName,
    );
    // @golemui/gui-lit registers <gui-form> when it is imported: its entry exports the element.
    const [litTag] = readSafeDefineTags('libs/gui/lit/src/lib/components/form.element.ts');
    expect(readExportedNames('libs/gui/lit/src/index.ts')).toContain('FormElement');
    expect(angularTag).toBe(litTag);

    const rows = [
      [
        'React',
        `\`<${reactName}>\` from \`@golemui/gui-react\``,
        `\`${events.react}={(e: FormSubmitEvent) => e.${data}}\``,
      ],
      [
        'Angular',
        `\`<${angularTag}>\` (\`${angularName}\` from \`@golemui/gui-angular\`)`,
        `\`(${events.angular})="onSubmit($event)"\``,
      ],
      ['Vue', `\`<${vueName}>\` from \`@golemui/gui-vue\``, `\`@${events.vue}="onSubmit"\``],
      [
        'Lit',
        `\`<${litTag}>\` (import \`@golemui/gui-lit\`)`,
        `\`@${events.lit}=\${(e: CustomEvent) => e.detail.${data}}\``,
      ],
      [
        'Vanilla',
        `\`<${litTag}>\` (import \`@golemui/gui-lit\`)`,
        `\`el.addEventListener('${events.lit}', (e) => e.detail.${data})\``,
      ],
    ];
    u.markdown(markdownTable(['Framework', 'Component', 'Submit wiring'], rows));
  },
);

// ---------------------------------------------------------------------------
// Lit server rendering needs formName
// ---------------------------------------------------------------------------
unit(
  'framework-setup-lit-ssr-formname',
  { target: './skills/golemui/references/framework-setup.md' },
  async (u) => {
    const formNameKey = key<FormInitConfig>('formName');
    const renderFormName = 'renderForm';
    const renderTemplateName = 'renderTemplate';
    expect(readExportedNames('libs/lit/src/ssr.ts')).toEqual(
      expect.arrayContaining([renderFormName, renderTemplateName]),
    );
    await preloadFormWidgets({ widgetLoaders });
    const formDef = { form: [{ kind: 'input', type: 'textinput', path: 'name', label: 'Name' }] };
    const formId = (markup: string) => /<form[^>]*id="([^"]+)"/.exec(markup)?.[1];

    // Without a formName, renderForm throws, and each render of the element has another id.
    await expect(
      renderForm({ config: { formDef, widgetLoaders }, validators: initValidators() }),
    ).rejects.toThrow(formNameKey);
    const first = await renderTemplate(html`<gui-form .config=${{ formDef }}></gui-form>`);
    const second = await renderTemplate(html`<gui-form .config=${{ formDef }}></gui-form>`);
    expect(formId(first)).toBeDefined();
    expect(formId(first)).not.toBe(formId(second));

    // With one, the id is the formName.
    const named = await renderForm({
      config: { formDef, widgetLoaders, [formNameKey]: 'signup' },
      validators: initValidators(),
    });
    expect(formId(named)).toBe('signup');

    u.value(
      `- \`${formNameKey}\` is mandatory. Without it the form element generates a random name, so the server markup and the client render use different ids. \`${renderFormName}\` throws when it is missing. \`${renderTemplateName}\` does not check it.`,
    );
  },
);

// ---------------------------------------------------------------------------
// setHealth, and the codes of the core
// ---------------------------------------------------------------------------

unit(
  'framework-setup-set-health',
  {
    target: './skills/golemui/references/framework-setup.md',
    values: { 'core-codes-below': CORE_CODES_BELOW },
  },
  (u) => {
    const setHealth = key<FormComponentHandle>('setHealth');
    const boundary = key<ComponentProps<typeof GuiForm>>('formHealthBoundary');
    const event = key<AngularFormComponent>('formHealth');
    checkSetHealthFreezes();

    u.value(
      `- \`${setHealth}(health: FormHealth)\` sets the form health from outside, for an error the form cannot see (e.g. the server is unreachable). \`{ status: 'errored', code, message }\` freezes the form, shows the \`${boundary}\` and sends \`${event}\`; \`{ status: 'ok' }\` clears it. Codes below ${CORE_CODES_BELOW} belong to the core, so use a code of ${CORE_CODES_BELOW} or more.`,
    );
  },
);

// ---------------------------------------------------------------------------
// The stylesheets, and where each host loads them
// ---------------------------------------------------------------------------
const TARGET = './skills/golemui/references/framework-setup.md';

unit('framework-setup-stylesheets', { target: TARGET }, (u) => {
  const { components, shared } = readFormStylesheets();
  u.value(
    'Then import the two stylesheets ONCE in the app entry, in this order (mandatory — without them the form renders unstyled):',
  );
  u.example('ts', `import '${components}';\nimport '${shared}';`);
});

/** The stylesheets of a starter, in the order it loads them. */
function starterStylesheets(file: string): string[] {
  const text = readFileSync(join(REPO_ROOT, file), 'utf8');
  return [...text.matchAll(/'(@golemui\/[^']+\.css)'/g)].map(([, name]) => name);
}

unit('framework-setup-react-ssr-stylesheets', { target: TARGET }, (u) => {
  const { components, shared } = readFormStylesheets();
  expect(starterStylesheets('templates/nextjs/src/app/layout.tsx')).toEqual([components, shared]);
  u.value(
    `- Import \`${components}\` and then \`${shared}\` once in the root layout; nothing is injected.`,
  );
});

unit('framework-setup-nuxt-stylesheets', { target: TARGET }, (u) => {
  const { components, shared } = readFormStylesheets();
  const nuxtConfig = 'nuxt.config.ts';
  expect(starterStylesheets(`templates/nuxt/${nuxtConfig}`)).toEqual([components, shared]);
  u.markdown(
    [
      'Load the stylesheets through',
      `\`css: ['${components}', '${shared}']\` in \`${nuxtConfig}\``,
      '(nothing is injected). Rules that follow from the preload:',
    ].join('\n'),
  );
});

// ---------------------------------------------------------------------------
// The snippets: each is a file of test/skillunit/examples that the type-check compiles, and it
// imports only packages that the install line of its framework installs
// ---------------------------------------------------------------------------
const [REACT, ANGULAR, VUE, LIT] = [0, 1, 2, 3];
const SNIPPETS: Array<{ id: string; file: string; framework: number }> = [
  { id: 'framework-setup-react-render', file: 'react-render.tsx', framework: REACT },
  { id: 'framework-setup-next-provider', file: 'next-provider.tsx', framework: REACT },
  { id: 'framework-setup-angular-ssr', file: 'angular-ssr.ts', framework: ANGULAR },
  { id: 'framework-setup-nuxt-plugin', file: 'nuxt-plugin.ts', framework: VUE },
  { id: 'framework-setup-lit-render', file: 'lit-render.ts', framework: LIT },
  { id: 'framework-setup-lit-ssr-server', file: 'lit-ssr-server.ts', framework: LIT },
  { id: 'framework-setup-lit-ssr-client', file: 'lit-ssr-client.ts', framework: LIT },
  { id: 'framework-setup-vanilla', file: 'vanilla.ts', framework: LIT },
];

for (const { id, file, framework } of SNIPPETS) {
  unit(id, { target: TARGET }, (u) => {
    const example = readExample(file);
    const packages = importedGolemuiPackages(example);
    for (const name of packages) expect(installs[framework]).toContain(name);
    u.example(file.endsWith('.tsx') ? 'tsx' : 'ts', example);
  });
}

unit('framework-setup-set-health-example', { target: TARGET }, (u) => {
  const example = readExample('set-health.ts');
  const code = Number(/code: ([\d_]+)/.exec(example)?.[1].replace(/_/g, ''));
  expect(code).toBeGreaterThanOrEqual(CORE_CODES_BELOW);
  u.example('ts', example);
});

// ---------------------------------------------------------------------------
// Vue SSR: formName is optional from the first Vue the adapter supports
// ---------------------------------------------------------------------------
const vuePeer = readJson<PackageJson>('libs/gui/vue/package.json').peerDependencies?.['vue'] ?? '';
const VUE_MINIMUM = Number(/^>=(\d+\.\d+)\.\d+$/.exec(vuePeer)?.[1]);

unit(
  'framework-setup-vue-ssr-formname',
  { target: TARGET, values: { vue: VUE_MINIMUM } },
  async (u) => {
    const formName = key<FormInitConfig>('formName');
    expect(readJson<PackageJson>('libs/vue/package.json').peerDependencies?.['vue']).toBe(vuePeer);
    // Two separate apps, as the server and the client are, render the form with the same id.
    const render = () =>
      renderVueToString(
        createSSRApp({
          render: () =>
            h(VueFormComponent, {
              config: { widgetLoaders: {}, formDef: { form: [] } },
              validators: initValidators(),
            }),
        }),
      );
    const formId = (markup: string) => /<form id="([^"]+)"/.exec(markup)?.[1];
    const [first, second] = [formId(await render()), formId(await render())];
    expect(first).toBeTruthy();
    expect(first).toBe(second);
    u.value(
      `- \`${formName}\` is optional on Vue ≥ ${VUE_MINIMUM} (the adapter derives a stable id on both sides); set it when the id in the markup must be predictable.`,
    );
  },
);

// ---------------------------------------------------------------------------
// The handle of each framework: where the runtime methods are
// ---------------------------------------------------------------------------
const RUNTIME_METHODS = [
  'getData',
  'setData',
  'setMeta',
  'setHealth',
  'replaceDefinition',
] as const;
type RuntimeMethod = (typeof RUNTIME_METHODS)[number];
/** Fails the type-check when a handle lacks a runtime method. */
type Handles = [
  Pick<FormComponentHandle, RuntimeMethod>,
  Pick<AngularFormComponent, RuntimeMethod>,
  Pick<GuiFormHandle, RuntimeMethod>,
  Pick<LitFormElement, RuntimeMethod>,
];

unit('framework-setup-handles', { target: TARGET }, (u) => {
  const handles: Array<keyof Handles[number]> = [...RUNTIME_METHODS];
  expect(handles).toHaveLength(RUNTIME_METHODS.length);
  const react = readJson<PackageJson>('libs/react/package.json').name;
  const angular = readJson<PackageJson>('libs/gui/angular/package.json').name;
  const vue = readJson<PackageJson>('libs/gui/vue/package.json').name;
  const [reactHandle, angularComponent, vueHandle, component] = [
    'FormComponentHandle',
    'FormComponent',
    'GuiFormHandle',
    'GuiForm',
  ];
  expect(readExportedNames('libs/react/src/index.ts')).toContain(reactHandle);
  expect(readExportedNames('libs/gui/angular/src/index.ts')).toContain(angularComponent);
  expect(readExportedNames('libs/gui/vue/src/index.ts')).toEqual(
    expect.arrayContaining([vueHandle, component]),
  );
  expect(readExportedNames('libs/gui/react/src/index.ts')).toContain(component);
  const [litTag] = readSafeDefineTags('libs/gui/lit/src/lib/components/form.element.ts');

  u.markdown(
    markdownTable(
      ['Framework', 'Handle'],
      [
        ['React', `\`ref\` on \`<${component}>\`, typed \`${reactHandle}\` from \`${react}\``],
        [
          'Angular',
          `\`viewChild(${angularComponent})\` (\`${angularComponent}\` from \`${angular}\`)`,
        ],
        ['Vue', `template \`ref\` on \`<${component}>\`, typed \`${vueHandle}\` from \`${vue}\``],
        ['Lit and vanilla', `the \`<${litTag}>\` element itself`],
      ],
    ),
  );
});
