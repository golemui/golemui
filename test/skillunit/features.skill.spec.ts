import { type ComponentProps } from 'react';
import { expect } from 'vitest';
import { key, unit } from 'skillunit/vitest';
import {
  FormContext,
  formEventNames,
  formHealth,
  identityTranslator,
  widgetErrors,
  type FormEvent,
  type FormEventRow,
  type FormEventWidget,
  type FormHealth,
  type FormInitConfig,
  type WidgetErrors,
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
  readTypeMemberNames,
} from './helpers';

const TARGET = './skills/golemui/references/features.md#golemui-features-index';

function createForm(formDef: Record<string, unknown>, data: Record<string, unknown>) {
  const context = new FormContext<unknown>();
  context.initialize({}, [], initValidators(), 'eager', {}, identityTranslator('en-US'), {});
  context.store.dispatch({ type: 'INITIALIZE', payload: { formName: 'events', formDef } });
  context.store.dispatch({ type: 'SET_DATA', payload: { data } });
  const events: FormEvent[] = [];
  context.events$.subscribe((event) => events.push(event));
  const emitFrom = (eventType: Parameters<typeof context.emitEvent>[0], uid: string) => {
    const widget = instanceOf(context.store.getState(), uid)?.source;
    expect(widget).toBeDefined();
    context.emitEvent(eventType, widget as Parameters<typeof context.emitEvent>[1]);
  };
  return { events, emitFrom };
}

unit('features-index', { target: TARGET }, (u) => {
  // 1. Form events & formHealth semantics
  const ctxValid = new FormContext();
  ctxValid.initialize({}, [], initValidators(), 'eager', {}, identityTranslator('en-US'), {});
  const seenValid: FormHealth[] = [];
  const sub1 = formHealth(ctxValid.store.state$).subscribe((h) => seenValid.push(h));
  ctxValid.store.dispatch({
    type: 'INITIALIZE',
    payload: {
      formName: 'test-valid',
      formDef: {
        form: [
          {
            kind: 'input',
            type: 'textinput',
            path: 'email',
            validator: { type: 'string', required: true, format: 'email' },
          },
        ],
      },
    },
  });
  ctxValid.store.dispatch({ type: 'SET_DATA', payload: { data: { email: 'not-an-email' } } });
  ctxValid.store.dispatch({ type: 'VALIDATE_ALL' });
  expect(ctxValid.store.getState().isFormValid).toBe(false);
  expect(seenValid.at(-1)).toEqual({ status: 'ok' });
  sub1.unsubscribe();

  const ctxErrored = new FormContext();
  ctxErrored.initialize({}, [], initValidators(), 'eager', {}, identityTranslator('en-US'), {});
  ctxErrored.store.dispatch({
    type: 'INITIALIZE',
    payload: { formName: 'test-err', formDef: 'not valid json {' },
  });
  expect(ctxErrored.store.getState().formHealth.status).toBe('errored');

  const ctxWidgetErr = new FormContext();
  ctxWidgetErr.initialize({}, [], initValidators(), 'eager', {}, identityTranslator('en-US'), {});
  const seenWidgetErrors: WidgetErrors[] = [];
  const sub2 = widgetErrors(ctxWidgetErr.store.state$).subscribe((errs) =>
    seenWidgetErrors.push(errs),
  );
  ctxWidgetErr.store.dispatch({
    type: 'INITIALIZE',
    payload: {
      formName: 'test-widget-err',
      formDef: {
        form: [
          {
            uid: 'brokenLabel',
            kind: 'input',
            type: 'textinput',
            path: 'name',
            label: '{{ $form.name = 1 }}',
          },
        ],
      },
    },
  });
  ctxWidgetErr.store.dispatch({ type: 'SET_DATA', payload: { data: {} } });
  expect(ctxWidgetErr.store.getState().formHealth).toEqual({ status: 'ok' });
  expect(seenWidgetErrors.at(-1)?.brokenLabel).toBeDefined();
  sub2.unsubscribe();
  expect(Object.keys(formEventNames)).toEqual(['submit', 'health', 'event', 'widgetErrors']);

  // 2. Widget events & repeater row payload
  const eventNames = ['load', 'change', 'filter', 'blur', 'click'];
  expect([...readSchemaEventNames()].sort()).toEqual([...eventNames].sort());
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
  emitFrom('click', 'save');
  emitFrom('change', 'email');
  emitFrom('change', 'name[1]');
  const [click, change, rowChange] = events;
  expect(click.name).toBe('save');
  expect(click.widget).toEqual({ uid: 'save', type: 'button' });
  expect(click).not.toHaveProperty('row');
  expect(change.widget).toEqual({ uid: 'email', type: 'textinput', path: 'email' });
  expect(rowChange.widget).toEqual({ uid: 'name[1]', type: 'textinput', path: 'users.1.name' });
  expect(rowChange.row).toEqual({ index: 1, indexes: [1], path: 'users.1' });

  // 3. Runtime methods & setHealth
  const reactMethods = readTypeMemberNames(
    'libs/react/src/lib/FormComponent.tsx',
    'FormComponentHandle',
  );
  checkSetHealthFreezes();
  const boundary = key<ComponentProps<typeof GuiForm>>('formHealthBoundary');

  // 4. Host functions
  const functions = key<FormInitConfig>('functions');
  const expression = '{{ $fn.grandTotal($form.lineItems) }}';
  const grandTotal = (items: Array<{ price: number }>) =>
    items.reduce((sum, item) => sum + item.price, 0);
  const fnCtx = new FormContext<unknown>();
  fnCtx.initialize({}, [], initValidators(), 'eager', {}, identityTranslator('en-US'), {}, { grandTotal });
  fnCtx.store.dispatch({
    type: 'INITIALIZE',
    payload: {
      formName: 'functions',
      formDef: {
        form: [{ uid: 'total', kind: 'display', type: 'typography', props: { text: `Total: ${expression}` } }],
      },
    },
  });
  fnCtx.store.dispatch({ type: 'SET_DATA', payload: { data: { lineItems: [{ price: 2 }, { price: 3 }] } } });
  expect(instanceOf(fnCtx.store.getState(), 'total')?.calculated?.current?.props?.['text']).toBe('Total: 5');

  // 5. Host services
  const dependencies = key<FormInitConfig>('dependencies');
  const depKeys = readTypeAliasKeys('libs/gui/shared/src/lib/shared.ts', 'Dependencies');
  const readers = readDependencyReaders([
    ...inputWidgets,
    ...actionWidgets,
    ...displayWidgets,
    ...layoutWidgets,
  ]);
  expect(Object.keys(readers).sort()).toEqual([...depKeys].sort());
  const markdown = key<Dependencies>('markdown');
  const uploadService = key<Dependencies>('uploadService');
  const charts = key<Dependencies>('charts');
  expect(depKeys).toEqual([markdown, uploadService, charts]);
  const parser = readTypeAliasMembers('libs/gui/components/src/lib/types.ts', 'MarkdownParser');
  const upload = readTypeAliasMembers('libs/gui/components/src/lib/types.ts', 'UploadService');
  const renderer: ChartRenderer = { mount: () => ({}) as ReturnType<ChartRenderer['mount']> };
  expect(readExportedNames('libs/gui/shared/src/index.ts')).toContain('ChartRenderer');
  expect(renderer.mount).toBeTypeOf('function');
  const guide = getConcept({ concept: 'host-services' }).markdown;
  for (const name of depKeys) expect(guide).toContain(`\`${name}\``);

  const codes = u.section.codes();
  const widgetKey = key<FormEvent>('widget');
  const rowKey = key<FormEvent>('row');
  const widgetShape = `{ ${key<FormEventWidget>('uid')}, ${key<FormEventWidget>('type')}, ${key<FormEventWidget>('path')}? }`;
  const rowShape = `{ ${key<FormEventRow>('index')}, ${key<FormEventRow>('indexes')}, ${key<FormEventRow>('path')} }`;
  expect(codes).toEqual(
    expect.arrayContaining([
      formEventNames.submit,
      formEventNames.health,
      formEventNames.event,
      formEventNames.widgetErrors,
      ...eventNames,
      widgetKey,
      rowKey,
      widgetShape,
      rowShape,
      ...reactMethods,
      boundary,
      functions,
      '$fn',
      dependencies,
      ...depKeys,
      `{ ${parser.join(', ')} }`,
      `{ ${upload.join(', ')} }`,
      'ChartRenderer',
      ...readers[markdown],
      ...readers[uploadService],
      ...readers[charts],
      `${GET_CONCEPT_TOOL.name}({ concept: "host-services" })`,
    ]),
  );
  expect(u.section.text).toContain(String(CORE_CODES_BELOW));
});
