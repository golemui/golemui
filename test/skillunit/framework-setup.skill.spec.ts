import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createElement, type ComponentProps } from 'react';
import { renderToString } from 'react-dom/server';
import { html } from 'lit';
import { createSSRApp, h } from 'vue';
import { renderToString as renderVueToString } from 'vue/server-renderer';
import { expect } from 'vitest';
import { key, unit } from 'skillunit/vitest';
import {
  preloadFormWidgets,
  type FormInitConfig,
  type FormSubmitEvent,
  type ValidateOn,
} from '@golemui/core';
import { type FormComponent as AngularFormComponent } from '@golemui/gui-angular';
import { widgetLoaders, type FormElement as LitFormElement } from '@golemui/gui-lit';
import { type GuiForm } from '@golemui/gui-react';
import { type GuiFormHandle } from '@golemui/gui-vue';
import { initValidators } from '@golemui/gui-validators';
import { renderForm, renderTemplate } from '@golemui/lit/ssr';
import { FormComponent as ReactFormComponent, type FormComponentHandle } from '@golemui/react';
import { FormComponent as VueFormComponent } from '@golemui/vue';
import {
  CORE_CODES_BELOW,
  REPO_ROOT,
  checkSetHealthFreezes,
  importedGolemuiPackages,
  readComponentSelector,
  readExample,
  readExportedNames,
  readFormStylesheets,
  readJson,
  readSafeDefineTags,
  readSubmitEvents,
  readTypeMemberNames,
  readValidateOnLiterals,
} from './helpers';

const FILE = './skills/golemui/references/framework-setup.md';

interface PackageJson {
  name: string;
  peerDependencies?: Record<string, string>;
  peerDependenciesMeta?: Record<string, { optional?: boolean }>;
}

const GUI_PACKAGES = [
  { comment: 'React', folder: 'libs/gui/react' },
  { comment: 'Angular', folder: 'libs/gui/angular' },
  { comment: 'Vue', folder: 'libs/gui/vue' },
  { comment: 'Lit AND vanilla JS (web component)', folder: 'libs/gui/lit' },
];

/** npm installs a missing peer, and a form does not use this one, so the skill does not name it. */
const PACKAGE_OF_APPS = '@golemui/apps';

function packagesToInstall(folder: string): string[] {
  const gui = readJson<PackageJson>(`${folder}/package.json`);
  const peers = Object.keys(gui.peerDependencies ?? {}).filter(
    (name) => name.startsWith('@golemui/') && name !== PACKAGE_OF_APPS,
  );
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

// ---------------------------------------------------------------------------
// Install + Stylesheets (zero-comment code block sync)
// ---------------------------------------------------------------------------
unit('framework-setup-install', { target: `${FILE}#install` }, (u) => {
  for (const install of installs) {
    expect(install).toHaveLength(PACKAGE_COUNT);
    expect(install.slice(3)).toEqual(installs[0].slice(3));
  }
  const nx = readJson<{ release?: { projectsRelationship?: string } }>('nx.json');
  expect(nx.release?.projectsRelationship ?? 'fixed').toBe('fixed');
  expect(litPackage.peerDependenciesMeta?.[LIT_SSR]?.optional).toBe(true);
  expect(LIT_SSR_RANGE).toMatch(/^\^\d+\.\d+\.\d+$/);

  u.syncMatch(/Install all \d+ packages/, `Install all ${PACKAGE_COUNT} packages`);

  const lines = GUI_PACKAGES.flatMap(({ comment }, index) => [
    `# ${comment}`,
    `npm i ${installs[index].join(' ')}`,
  ]);
  const minimum = LIT_SSR_RANGE.slice(1);
  u.syncCodeBlock(
    'bash',
    [
      ...lines,
      `# Lit server rendering (Astro, plain Node) additionally needs the optional peer, ${minimum} or later:`,
      `npm i ${LIT_SSR}@${LIT_SSR_RANGE}`,
    ].join('\n'),
  );

  const { components, shared } = readFormStylesheets();
  u.syncCodeBlock('ts', `import '${components}';\nimport '${shared}';`);
});

// ---------------------------------------------------------------------------
// Submit event matrix (zero-comment table sync)
// ---------------------------------------------------------------------------
unit(
  'framework-setup-submit-wiring',
  { target: `${FILE}#submit-event-per-framework-matrix` },
  (u) => {
    const events = readSubmitEvents();
    const data = key<FormSubmitEvent>('data');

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
    const [litTag] = readSafeDefineTags('libs/gui/lit/src/lib/components/form.element.ts');
    expect(readExportedNames('libs/gui/lit/src/index.ts')).toContain('FormElement');
    expect(angularTag).toBe(litTag);

    u.syncTable({
      headers: ['Framework', 'Component', 'Submit wiring'],
      rows: [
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
      ],
    });
  },
);

// ---------------------------------------------------------------------------
// Render snippets — every type-checked example synced under its own subheading
// ---------------------------------------------------------------------------
const [REACT, ANGULAR, VUE, LIT] = [0, 1, 2, 3];
const SNIPPETS: Array<{
  id: string;
  file: string;
  framework: number;
  heading: string;
  lang: string;
  index?: number;
}> = [
  {
    id: 'framework-setup-react-render',
    file: 'react-render.tsx',
    framework: REACT,
    heading: 'react',
    lang: 'tsx',
  },
  {
    id: 'framework-setup-next-provider',
    file: 'next-provider.tsx',
    framework: REACT,
    heading: 'react-ssr-nextjs-app-router',
    lang: 'tsx',
  },
  {
    id: 'framework-setup-angular-ssr',
    file: 'angular-ssr.ts',
    framework: ANGULAR,
    heading: 'angular-ssr',
    lang: 'ts',
  },
  {
    id: 'framework-setup-nuxt-plugin',
    file: 'nuxt-plugin.ts',
    framework: VUE,
    heading: 'vue-ssr-nuxt',
    lang: 'ts',
  },
  {
    id: 'framework-setup-lit-render',
    file: 'lit-render.ts',
    framework: LIT,
    heading: 'lit',
    lang: 'ts',
  },
  {
    id: 'framework-setup-lit-ssr-server',
    file: 'lit-ssr-server.ts',
    framework: LIT,
    heading: 'lit-ssr-astro-or-any-node-server',
    lang: 'ts',
    index: 0,
  },
  {
    id: 'framework-setup-lit-ssr-client',
    file: 'lit-ssr-client.ts',
    framework: LIT,
    heading: 'lit-ssr-astro-or-any-node-server',
    lang: 'ts',
    index: 1,
  },
  {
    id: 'framework-setup-vanilla',
    file: 'vanilla.ts',
    framework: LIT,
    heading: 'vanilla-js',
    lang: 'ts',
  },
];

for (const { id, file, framework, heading, lang, index = 0 } of SNIPPETS) {
  unit(id, { target: `${FILE}#${heading}` }, (u) => {
    const example = readExample(file);
    for (const pkg of importedGolemuiPackages(example)) {
      expect(installs[framework]).toContain(pkg);
    }
    u.syncCodeBlock(lang, example, index);
  });
}

unit('framework-setup-angular-template', { target: `${FILE}#angular` }, (u) => {
  const events = readSubmitEvents();
  const angularTag = readComponentSelector(
    'libs/gui/angular/src/lib/components/form/form.component.ts',
    'FormComponent',
  );
  u.syncCodeBlock(
    'html',
    `<${angularTag} [config]="{ formDef: form }" (${events.angular})="onSubmit($event)"></${angularTag}>`,
  );
});

unit('framework-setup-vue-template', { target: `${FILE}#vue` }, (u) => {
  const events = readSubmitEvents();
  u.syncCodeBlock('vue', `<GuiForm :config="{ formDef: form }" @${events.vue}="onSubmit" />`);
});

// ---------------------------------------------------------------------------
// SSR rules & validateOn inside #render-snippets
// ---------------------------------------------------------------------------
function starterStylesheets(file: string): string[] {
  const text = readFileSync(join(REPO_ROOT, file), 'utf8');
  return [...text.matchAll(/'(@golemui\/[^']+\.css)'/g)].map(([, name]) => name);
}

const vuePeer = readJson<PackageJson>('libs/gui/vue/package.json').peerDependencies?.['vue'] ?? '';
const VUE_MINIMUM = Number(/^>=(\d+\.\d+)\.\d+$/.exec(vuePeer)?.[1]);

unit('framework-setup-ssr-and-validate-on', { target: `${FILE}#render-snippets` }, async (u) => {
  const text = u.section.text;
  const codes = u.section.codes();
  const { components, shared } = readFormStylesheets();

  // React SSR stylesheets & stable formName via useId()
  expect(starterStylesheets('templates/nextjs/src/app/layout.tsx')).toEqual([components, shared]);
  const reactConfig: FormInitConfig<never> = { widgetLoaders: {}, formDef: { form: [] } };
  const reactId1 = /<form id="([^"]+)"/.exec(
    renderToString(
      createElement(ReactFormComponent, { config: reactConfig, validators: initValidators() }),
    ),
  )?.[1];
  const reactId2 = /<form id="([^"]+)"/.exec(
    renderToString(
      createElement(ReactFormComponent, { config: reactConfig, validators: initValidators() }),
    ),
  )?.[1];
  expect(reactId1).toBeTruthy();
  expect(reactId1).toBe(reactId2);
  expect(codes).toContain('useId()');

  // Vue SSR stylesheets & stable formName on Vue >= VUE_MINIMUM
  expect(starterStylesheets('templates/nuxt/nuxt.config.ts')).toEqual([components, shared]);
  expect(readJson<PackageJson>('libs/vue/package.json').peerDependencies?.['vue']).toBe(vuePeer);
  const renderVue = () =>
    renderVueToString(
      createSSRApp({
        render: () =>
          h(VueFormComponent, {
            config: { widgetLoaders: {}, formDef: { form: [] } },
            validators: initValidators(),
          }),
      }),
    );
  const vueId1 = /<form id="([^"]+)"/.exec(await renderVue())?.[1];
  const vueId2 = /<form id="([^"]+)"/.exec(await renderVue())?.[1];
  expect(vueId1).toBeTruthy();
  expect(vueId1).toBe(vueId2);
  expect(text).toContain(`Vue ≥ ${VUE_MINIMUM}`);
  expect(codes).toContain(`css: ['${components}', '${shared}']`);

  // Lit SSR formName mandatory
  const formNameKey = key<FormInitConfig>('formName');
  expect(readExportedNames('libs/lit/src/ssr.ts')).toEqual(
    expect.arrayContaining(['renderForm', 'renderTemplate']),
  );
  await preloadFormWidgets({ widgetLoaders });
  const formDef = { form: [{ kind: 'input', type: 'textinput', path: 'name', label: 'Name' }] };
  const formId = (markup: string) => /<form[^>]*id="([^"]+)"/.exec(markup)?.[1];
  await expect(
    renderForm({ config: { formDef, widgetLoaders }, validators: initValidators() }),
  ).rejects.toThrow(formNameKey);
  const litFirst = await renderTemplate(html`<gui-form .config=${{ formDef }}></gui-form>`);
  const litSecond = await renderTemplate(html`<gui-form .config=${{ formDef }}></gui-form>`);
  expect(formId(litFirst)).not.toBe(formId(litSecond));
  const named = await renderForm({
    config: { formDef, widgetLoaders, [formNameKey]: 'signup' },
    validators: initValidators(),
  });
  expect(formId(named)).toBe('signup');
  expect(codes).toEqual(expect.arrayContaining([formNameKey, 'renderForm', 'renderTemplate']));

  // validateOn literals
  const validateOnKey = key<FormInitConfig>('validateOn');
  const { scalars, arrayElements } = readValidateOnLiterals('libs/core/src/lib/shared.ts');
  const validScalar: ValidateOn = 'blur';
  const validArray: ValidateOn = ['change', 'blur'];
  expect(scalars).toContain(validScalar);
  expect(arrayElements).toEqual(expect.arrayContaining(validArray));
  expect(codes).toEqual(expect.arrayContaining([validateOnKey, ...scalars, ...arrayElements]));
});

// ---------------------------------------------------------------------------
// Runtime methods, handles table, and setHealth example
// ---------------------------------------------------------------------------
function readSharedRuntimeMethods(): string[] {
  const reactMethods = readTypeMemberNames(
    'libs/react/src/lib/FormComponent.tsx',
    'FormComponentHandle',
  );
  const vueMethods = readTypeMemberNames(
    'libs/gui/vue/src/lib/components/Form.types.ts',
    'GuiFormHandle',
  );
  const litMethods = readTypeMemberNames(
    'libs/lit/src/lib/components/form/createFormComponent.ts',
    'WidgetSetFormElement',
  ).filter(
    (m) => !['config', 'autocomplete', 'formHealthBoundary', 'widgetErrorFallback'].includes(m),
  );
  const angularMethods = readTypeMemberNames(
    'libs/gui/angular/src/lib/components/form/form.component.ts',
    'FormComponent',
  ).filter((m) => m !== 'ngAfterViewInit');

  expect(vueMethods).toEqual(reactMethods);
  expect(litMethods).toEqual(reactMethods);
  expect(angularMethods).toEqual(reactMethods);
  return reactMethods;
}

const RUNTIME_METHODS = [
  'getData',
  'setData',
  'setMeta',
  'setHealth',
  'replaceDefinition',
] as const;
type RuntimeMethod = (typeof RUNTIME_METHODS)[number];
type Handles = [
  Pick<FormComponentHandle, RuntimeMethod>,
  Pick<AngularFormComponent, RuntimeMethod>,
  Pick<GuiFormHandle, RuntimeMethod>,
  Pick<LitFormElement, RuntimeMethod>,
];

const RUNTIME_SECTION = `${FILE}#runtime-methods`;

unit('framework-setup-handles-and-sethealth', { target: RUNTIME_SECTION }, (u) => {
  const methods = readSharedRuntimeMethods();
  const handles: Array<keyof Handles[number]> = [...RUNTIME_METHODS];
  expect(methods).toEqual(handles);

  // Verify setHealth freezes form and core codes < CORE_CODES_BELOW
  checkSetHealthFreezes();
  const boundary = key<ComponentProps<typeof GuiForm>>('formHealthBoundary');
  const event = key<AngularFormComponent>('formHealth');
  expect(u.section.text).toContain(`${methods.length} methods`);
  expect(u.section.text).toContain(`Codes below ${CORE_CODES_BELOW}`);
  expect(u.section.codes()).toEqual(expect.arrayContaining([...methods, boundary, event]));

  const react = readJson<PackageJson>('libs/react/package.json').name;
  const angular = readJson<PackageJson>('libs/gui/angular/package.json').name;
  const vue = readJson<PackageJson>('libs/gui/vue/package.json').name;
  expect(readExportedNames('libs/react/src/index.ts')).toContain('FormComponentHandle');
  expect(readExportedNames('libs/gui/angular/src/index.ts')).toContain('FormComponent');
  expect(readExportedNames('libs/gui/vue/src/index.ts')).toEqual(
    expect.arrayContaining(['GuiFormHandle', 'GuiForm']),
  );
  expect(readExportedNames('libs/gui/react/src/index.ts')).toContain('GuiForm');
  const [litTag] = readSafeDefineTags('libs/gui/lit/src/lib/components/form.element.ts');

  u.syncTable({
    headers: ['Framework', 'Handle'],
    rows: [
      ['React', `\`ref\` on \`<GuiForm>\`, typed \`FormComponentHandle\` from \`${react}\``],
      ['Angular', `\`viewChild(FormComponent)\` (\`FormComponent\` from \`${angular}\`)`],
      ['Vue', `template \`ref\` on \`<GuiForm>\`, typed \`GuiFormHandle\` from \`${vue}\``],
      ['Lit and vanilla', `the \`<${litTag}>\` element itself`],
    ],
  });

  const setHealthExample = readExample('set-health.ts');
  const code = Number(/code: ([\d_]+)/.exec(setHealthExample)?.[1].replace(/_/g, ''));
  expect(code).toBeGreaterThanOrEqual(CORE_CODES_BELOW);
  u.syncCodeBlock('ts', setHealthExample, 0);
});

// ---------------------------------------------------------------------------
// CI Node version & SSR starters (zero-comment inline syncMatch)
// ---------------------------------------------------------------------------
const NVMRC_VERSION = readFileSync(join(REPO_ROOT, '.nvmrc'), 'utf8').trim();
const CI_NODE_MAJOR = Number(NVMRC_VERSION.split('.')[0]);

unit(
  'framework-setup-ci-node-version',
  { target: `${FILE}#ssr-rules-shared-by-every-framework` },
  (u) => {
    expect(Number.isInteger(CI_NODE_MAJOR) && CI_NODE_MAJOR > 0).toBe(true);
    for (const workflow of ['.github/workflows/ci.yml', '.github/workflows/ssr.yml']) {
      const content = readFileSync(join(REPO_ROOT, workflow), 'utf8');
      expect(content).toContain('node-version-file: .nvmrc');
    }
    u.syncMatch(/CI tests on Node \d+/, `CI tests on Node ${CI_NODE_MAJOR}`);
  },
);

unit('framework-setup-ssr-starters', { target: `${FILE}#full-component-reference` }, (u) => {
  const ssrFrameworkByDep: Record<string, string> = {
    next: 'React',
    '@analogjs/platform': 'Angular',
    nuxt: 'Vue',
    astro: 'Lit',
  };
  const order = ['React', 'Angular', 'Vue', 'Lit'];
  const templatesDir = join(REPO_ROOT, 'templates');
  const starters: Array<{ dir: string; framework: string }> = [];

  for (const entry of readdirSync(templatesDir, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    const pkgPath = join(templatesDir, entry.name, 'package.json');
    if (!existsSync(pkgPath)) continue;
    const pkg = JSON.parse(readFileSync(pkgPath, 'utf8')) as {
      dependencies?: Record<string, string>;
      devDependencies?: Record<string, string>;
    };
    const allDeps = { ...pkg.dependencies, ...pkg.devDependencies };
    const matchedDep = Object.keys(ssrFrameworkByDep).find((dep) => dep in allDeps);
    if (matchedDep) {
      starters.push({ dir: `templates/${entry.name}`, framework: ssrFrameworkByDep[matchedDep] });
    }
  }

  starters.sort((a, b) => order.indexOf(a.framework) - order.indexOf(b.framework));
  expect(starters.length).toBeGreaterThan(0);

  const list = starters.map((s) => `\`${s.dir}\` (${s.framework})`).join(', ');
  u.syncMatch(
    /SSR starters in the GolemUI repo: [^\n]+/,
    `SSR starters in the GolemUI repo: ${list}.`,
  );
});
