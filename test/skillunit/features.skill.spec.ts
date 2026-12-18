import { type ComponentProps } from 'react';
import { expect } from 'vitest';
import { and, code, key, unit } from 'skillunit/vitest';
import {
  FormContext,
  formEventNames,
  identityTranslator,
  type FormEvent,
  type FormEventRow,
  type FormEventWidget,
  type FormInitConfig,
} from '@golemui/core';
import { type ChartRenderer, type Dependencies } from '@golemui/gui-shared';
import {
  actionWidgets,
  displayWidgets,
  inputWidgets,
  layoutWidgets,
} from '@golemui/gui-shared/internals';
import { GET_CONCEPT_TOOL, getConcept } from '@golemui/gui-mcp';
import { initValidators } from '@golemui/gui-validators';
import { type GuiForm } from '@golemui/gui-react';
import { type FormComponentHandle } from '@golemui/react';
import {
  CORE_CODES_BELOW,
  checkSetHealthFreezes,
  instanceOf,
  readDependencyReaders,
  readExportedNames,
  readSchemaEventNames,
  readTypeAliasKeys,
  readTypeAliasMembers,
} from './helpers';

const TARGET = './skills/golemui/references/features.md';

/** A form without a framework: it records the events it sends. */
function createForm(formDef: Record<string, unknown>, data: Record<string, unknown>) {
  const context = new FormContext<unknown>();
  context.initialize({}, [], initValidators(), 'eager', {}, identityTranslator('en-US'), {});
  context.store.dispatch({ type: 'INITIALIZE', payload: { formName: 'events', formDef } });
  context.store.dispatch({ type: 'SET_DATA', payload: { data } });
  const events: FormEvent[] = [];
  context.events$.subscribe((event) => events.push(event));
  /** Sends an event as an adapter does, from the widget of the instance of `uid`. */
  const emitFrom = (eventType: Parameters<typeof context.emitEvent>[0], uid: string) => {
    const widget = instanceOf(context.store.getState(), uid)?.source;
    expect(widget).toBeDefined();
    context.emitEvent(eventType, widget as Parameters<typeof context.emitEvent>[1]);
  };
  return { events, emitFrom };
}

// ---------------------------------------------------------------------------
// Widget events: the names under `on`, and what each event carries
// ---------------------------------------------------------------------------
const ROW = 1;

unit('features-widget-events', { target: TARGET, values: { row: ROW } }, (u) => {
  const names = ['load', 'change', 'filter', 'blur', 'click'];
  expect([...readSchemaEventNames()].sort()).toEqual([...names].sort());

  const { events, emitFrom } = createForm(
    {
      form: [
        { uid: 'email', kind: 'input', type: 'textinput', path: 'email', on: { change: 'edit' } },
        { uid: 'save', kind: 'action', type: 'button', label: 'Save', on: { click: 'save' } },
        {
          uid: 'users',
          kind: 'input',
          type: 'repeater',
          path: 'users',
          props: {
            template: {
              uid: 'userRow',
              kind: 'layout',
              type: 'grid',
              children: [
                {
                  uid: 'name',
                  kind: 'input',
                  type: 'textinput',
                  path: 'users.items.name',
                  on: { change: 'rename' },
                },
              ],
            },
          },
        },
      ],
    },
    { email: 'ada@example.com', users: [{ name: 'Ada' }, { name: 'Linus' }] },
  );

  // The name under `on` is the name of the event; each event names the widget that sent it.
  emitFrom('click', 'save');
  emitFrom('change', 'email');
  emitFrom('change', `name[${ROW}]`);
  const [click, change, rowChange] = events;
  expect(click.name).toBe('save');
  expect(click.widget).toEqual({ uid: 'save', type: 'button' });
  expect(click).not.toHaveProperty('row');
  expect(change.widget).toEqual({ uid: 'email', type: 'textinput', path: 'email' });
  expect(change).not.toHaveProperty('row');

  // Inside a repeater row: the uid and the path of the row, and the row itself.
  const rowUid = `name[${ROW}]`;
  const rowPath = `users.${ROW}.name`;
  expect(rowChange.name).toBe('rename');
  expect(rowChange.widget).toEqual({ uid: rowUid, type: 'textinput', path: rowPath });
  expect(rowChange.row).toEqual({ index: ROW, indexes: [ROW], path: `users.${ROW}` });

  const widget = key<FormEvent>('widget');
  const row = key<FormEvent>('row');
  const widgetKeys = [
    key<FormEventWidget>('uid'),
    key<FormEventWidget>('type'),
    `${key<FormEventWidget>('path')}?`,
  ];
  const rowKeys = [
    key<FormEventRow>('index'),
    key<FormEventRow>('indexes'),
    key<FormEventRow>('path'),
  ];
  u.markdown(
    [
      `  A widget names its events under \`on\` (${code(names).join(', ')}), for`,
      `  example \`"on": { "click": "save" }\`. The host handles each name in its \`${formEventNames.event}\` handler.`,
      `  Every event carries \`${widget}\` (\`{ ${widgetKeys.join(', ')} }\`), the widget that sent it, so one handler`,
      `  can serve many widgets; \`path\` is set for inputs only. An event from a widget inside a repeater`,
      `  row also carries \`${row}\` (\`{ ${rowKeys.join(', ')} }\`), so the host can tell the rows apart, and`,
      `  its \`${widget}.uid\` and \`${widget}.path\` are the ones of the row (\`${rowUid}\`, \`${rowPath}\`).`,
      '  https://golemui.com/json/features/events.md',
    ].join('\n'),
  );
});

// ---------------------------------------------------------------------------
// setHealth, in the list of runtime methods
// ---------------------------------------------------------------------------
unit(
  'features-set-health',
  { target: TARGET, values: { 'core-codes-below': CORE_CODES_BELOW } },
  (u) => {
    checkSetHealthFreezes();
    const setHealth = key<FormComponentHandle>('setHealth');
    const boundary = key<ComponentProps<typeof GuiForm>>('formHealthBoundary');
    u.markdown(
      [
        `  \`${setHealth}({ status: 'errored', code, message })\` freezes the form and shows the`,
        `  \`${boundary}\` until \`${setHealth}({ status: 'ok' })\` (codes below ${CORE_CODES_BELOW} belong to the core).`,
        '  Per-framework handles: `framework-setup.md`.',
        '  https://golemui.com/json/features/runtime-methods.md',
      ].join('\n'),
    );
  },
);

// ---------------------------------------------------------------------------
// Host functions: `functions` in the config, `$fn` in expressions
// ---------------------------------------------------------------------------
unit('features-host-functions', { target: TARGET }, (u) => {
  const functions = key<FormInitConfig>('functions');
  const expression = '{{ $fn.grandTotal($form.lineItems) }}';
  const grandTotal = (items: Array<{ price: number }>) =>
    items.reduce((sum, item) => sum + item.price, 0);

  const context = new FormContext<unknown>();
  context.initialize(
    {},
    [],
    initValidators(),
    'eager',
    {},
    identityTranslator('en-US'),
    {},
    {
      grandTotal,
    },
  );
  context.store.dispatch({
    type: 'INITIALIZE',
    payload: {
      formName: 'functions',
      formDef: {
        form: [
          {
            uid: 'total',
            kind: 'display',
            type: 'typography',
            props: { text: `Total: ${expression}` },
          },
        ],
      },
    },
  });
  context.store.dispatch({
    type: 'SET_DATA',
    payload: { data: { lineItems: [{ price: 2 }, { price: 3 }] } },
  });
  const text = instanceOf(context.store.getState(), 'total')?.calculated?.current?.props?.['text'];
  expect(text).toBe(`Total: ${grandTotal([{ price: 2 }, { price: 3 }])}`);

  u.markdown(
    [
      `- **Host functions** - pure functions that the host passes in the \`${functions}\` entry of the`,
      '  config. Expressions call them through `$fn`, for example',
      `  \`"text": "Total: ${expression}"\`.`,
      '  https://golemui.com/json/features/host-functions.md',
    ].join('\n'),
  );
});

// ---------------------------------------------------------------------------
// Host services: the keys of `dependencies`, and the widgets that read each
// ---------------------------------------------------------------------------
unit('features-host-services', { target: TARGET }, (u) => {
  const dependencies = key<FormInitConfig>('dependencies');
  const keys = readTypeAliasKeys('libs/gui/shared/src/lib/shared.ts', 'Dependencies');
  const readers = readDependencyReaders([
    ...inputWidgets,
    ...actionWidgets,
    ...displayWidgets,
    ...layoutWidgets,
  ]);
  // Each key is read by a widget, and no widget reads a key the type does not have.
  expect(Object.keys(readers).sort()).toEqual([...keys].sort());

  // What each key takes.
  const markdown = key<Dependencies>('markdown');
  const uploadService = key<Dependencies>('uploadService');
  const charts = key<Dependencies>('charts');
  expect(keys).toEqual([markdown, uploadService, charts]);
  const parser = readTypeAliasMembers('libs/gui/components/src/lib/types.ts', 'MarkdownParser');
  const upload = readTypeAliasMembers('libs/gui/components/src/lib/types.ts', 'UploadService');
  const renderer: ChartRenderer = { mount: () => ({}) as ReturnType<ChartRenderer['mount']> };
  const direct: NonNullable<Dependencies['charts']> = renderer;
  const loader: NonNullable<Dependencies['charts']> = async () => renderer;
  expect([direct, typeof loader]).toEqual([renderer, 'function']);
  const rendererName = 'ChartRenderer';
  expect(readExportedNames('libs/gui/shared/src/index.ts')).toContain(rendererName);

  // The MCP guide covers the same keys.
  const concept = 'host-services';
  expect(GET_CONCEPT_TOOL.inputSchema.properties.concept.enum).toContain(concept);
  const guide = JSON.stringify(getConcept({ concept }));
  for (const name of keys) expect(guide).toContain(`\`${name}\``);

  const readBy = (name: string) => `read by ${and(code(readers[name]))}`;
  u.value(
    `- **Host services** — the host passes them in the \`${dependencies}\` entry of the init config: \`${markdown}\` (\`{ ${parser.join(', ')} }\`, ${readBy(markdown)}), \`${uploadService}\` (\`{ ${upload.join(', ')} }\`, ${readBy(uploadService)}) and \`${charts}\` (a \`${rendererName}\`, or a function that loads one, ${readBy(charts)}). MCP: \`${GET_CONCEPT_TOOL.name}({ concept: "${concept}" })\`.`,
  );
});
