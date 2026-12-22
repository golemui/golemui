import { describe, expect, it } from 'vitest';
import { newDecodeContext, reportedIssues, ROOT_PLACE } from '../decode/decoders';
import type { AppIssue, AppIssueCode } from '../issues/app-issue';
import type { AppPageBody } from './page-body';
import { decodePageBody, widgetsOf } from './page-body';

function decode(json: unknown): { pageBody: AppPageBody | undefined; issues: AppIssue[] } {
  const context = newDecodeContext();
  const pageBody = decodePageBody(json, ROOT_PLACE, context);
  return { pageBody, issues: reportedIssues(context) };
}

function issue(code: AppIssueCode, path: string, message: string): AppIssue {
  return { code, severity: 'error', message, path };
}

const ROW_TEMPLATE = {
  kind: 'layout',
  type: 'grid',
  children: [
    { kind: 'input', type: 'textinput', path: 'lines.items.amount' },
    {
      kind: 'input',
      type: 'repeater',
      path: 'lines.items.taxes',
      props: { template: { kind: 'layout', type: 'grid', children: [] } },
    },
  ],
};

const PAGE_BODY = {
  states: { business: "$form.type === 'business'" },
  body: [
    { kind: 'input', type: 'textinput', path: 'name', 'label.business': 'Company' },
    {
      kind: 'layout',
      type: 'grid',
      children: [
        { kind: 'action', type: 'button', uid: 'save' },
        { kind: 'input', type: 'repeater', path: 'lines', props: { template: ROW_TEMPLATE } },
      ],
    },
    { kind: 'display', type: 'divider' },
  ],
};

describe('decodePageBody', () => {
  it('gives a copy of a page body with states and of one with no states', () => {
    const withStates = decode(PAGE_BODY);
    expect(withStates).toStrictEqual({ pageBody: PAGE_BODY, issues: [] });
    expect(withStates.pageBody === PAGE_BODY).toBe(false);
    expect(decode({ body: [] })).toStrictEqual({ pageBody: { body: [] }, issues: [] });
  });

  it.each<[string, unknown, string]>([
    ['a list of widgets', [], 'an array of 0 items'],
    ['null', null, 'null'],
    ['a text', '{ "body": [] }', 'the string "{ \\"body\\": [] }"'],
  ])('reports %s in place of the page body', (_name, json, got) => {
    expect(decode(json)).toStrictEqual({
      pageBody: undefined,
      issues: [issue('INVALID_TYPE', '', `Expected a page body object, got ${got}.`)],
    });
  });

  it('reports a missing body and each key that a page body does not have', () => {
    expect(decode({ title: 'Home', form: [] }).issues).toStrictEqual([
      issue(
        'UNKNOWN_KEY',
        '/title',
        'Unknown key "title" on the page body. Allowed keys: states, body.',
      ),
      issue(
        'UNKNOWN_KEY',
        '/form',
        'Unknown key "form" on the page body. Allowed keys: states, body. Did you mean "body"?',
      ),
      issue('MISSING_KEY', '/body', 'Missing required key "body" on the page body.'),
    ]);
  });

  it('reports a wrong state and a wrong widget with the rules of a document', () => {
    const json = { states: { business: 5 }, body: [5, { kind: 'input', type: 'textinput' }] };
    expect(decode(json).issues).toStrictEqual([
      issue(
        'INVALID_TYPE',
        '/states/business',
        'Invalid state "business": expected a string, got the number 5.',
      ),
      issue(
        'INVALID_TYPE',
        '/body/0',
        'Invalid widget at index 0: expected a widget object, got the number 5.',
      ),
      issue('MISSING_KEY', '/body/1/path', 'Missing required key "path" on a widget.'),
    ]);
  });
});

describe('widgetsOf', () => {
  it('lists each widget before the widgets inside it, in the order of the document', () => {
    const { pageBody } = decode(PAGE_BODY);
    const widgets = pageBody === undefined ? [] : widgetsOf(pageBody);
    const places = widgets.map((placed) => `${placed.pointer} ${placed.widget.type}`);
    expect(places).toStrictEqual([
      '/body/0 textinput',
      '/body/1 grid',
      '/body/1/children/0 button',
      '/body/1/children/1 repeater',
      '/body/1/children/1/props/template grid',
      '/body/1/children/1/props/template/children/0 textinput',
      '/body/1/children/1/props/template/children/1 repeater',
      '/body/1/children/1/props/template/children/1/props/template grid',
      '/body/2 divider',
    ]);
  });

  it('gives the widget objects of the page body', () => {
    const { pageBody } = decode(PAGE_BODY);
    const widgets = pageBody === undefined ? [] : widgetsOf(pageBody);
    expect(widgets).toHaveLength(9);
    expect(widgets[0].widget === pageBody?.body[0]).toBe(true);
    expect(widgets[8].widget === pageBody?.body[2]).toBe(true);
  });

  it('marks the row template of each repeater, and no other widget', () => {
    const { pageBody } = decode(PAGE_BODY);
    const widgets = pageBody === undefined ? [] : widgetsOf(pageBody);
    const rowTemplates = widgets.filter((placed) => placed.isRowTemplate);
    expect(rowTemplates.map((placed) => placed.pointer)).toStrictEqual([
      '/body/1/children/1/props/template',
      '/body/1/children/1/props/template/children/1/props/template',
    ]);
  });

  it('reads `props.template` as a widget only for the type `repeater`', () => {
    const template = { kind: 'display', type: 'divider' };
    const { pageBody } = decode({
      body: [{ kind: 'display', type: 'card', props: { template } }],
    });
    const widgets = pageBody === undefined ? [] : widgetsOf(pageBody);
    expect(widgets.map((placed) => `${placed.pointer} ${placed.widget.type}`)).toStrictEqual([
      '/body/0 card',
    ]);
  });

  it('gives each widget in the row of a repeater the start of the paths of that row', () => {
    const { pageBody } = decode(PAGE_BODY);
    const widgets = pageBody === undefined ? [] : widgetsOf(pageBody);
    expect(widgets.map((placed) => placed.rowPathStart)).toStrictEqual([
      undefined,
      undefined,
      undefined,
      undefined,
      'lines.items.',
      'lines.items.',
      'lines.items.',
      'lines.items.taxes.items.',
      undefined,
    ]);
  });

  it('gives each widget in the row of a repeater the first row of each repeater around it', () => {
    const { pageBody } = decode(PAGE_BODY);
    const widgets = pageBody === undefined ? [] : widgetsOf(pageBody);
    const row = { declaredItemPath: 'lines.items', itemPath: 'lines.0', index: 0 };
    const innerRow = {
      declaredItemPath: 'lines.items.taxes.items',
      itemPath: 'lines.0.taxes.0',
      index: 0,
    };
    expect(widgets.map((placed) => placed.rows)).toStrictEqual([
      [],
      [],
      [],
      [],
      [row],
      [row],
      [row],
      [row, innerRow],
      [],
    ]);
  });

  it.each(['lines..all', '', '{{ $form.key }}', 'lines.__proto__'])(
    'gives no start of the paths for the row of a repeater with the path "%s"',
    (path) => {
      const template = { kind: 'layout', type: 'grid', children: [] };
      const { pageBody } = decode({
        body: [{ kind: 'input', type: 'repeater', path, props: { template } }],
      });
      const widgets = pageBody === undefined ? [] : widgetsOf(pageBody);
      expect(widgets.map((placed) => placed.rowPathStart)).toStrictEqual([undefined, undefined]);
      expect(widgets.map((placed) => placed.rows)).toStrictEqual([[], []]);
    },
  );

  it('gives no start of the paths for the row of a repeater that is outside its own row', () => {
    const template = { kind: 'layout', type: 'grid', children: [] };
    const innerRepeater = { kind: 'input', type: 'repeater', path: 'taxes', props: { template } };
    const rowTemplate = { kind: 'layout', type: 'grid', children: [innerRepeater] };
    const { pageBody } = decode({
      body: [{ kind: 'input', type: 'repeater', path: 'lines', props: { template: rowTemplate } }],
    });
    const widgets = pageBody === undefined ? [] : widgetsOf(pageBody);
    expect(widgets.map((placed) => placed.rowPathStart)).toStrictEqual([
      undefined,
      'lines.items.',
      'lines.items.',
      undefined,
    ]);
  });

  it('gives only the rows around a repeater whose path has a fault', () => {
    const repeaterWith = (path: string, children: unknown[]) => {
      const template = { kind: 'layout', type: 'grid', children };
      return { kind: 'input', type: 'repeater', path, props: { template } };
    };
    const innermost = repeaterWith('lines.items..taxes.items.parts', []);
    const { pageBody } = decode({
      body: [repeaterWith('lines', [repeaterWith('lines.items..taxes', [innermost])])],
    });
    const widgets = pageBody === undefined ? [] : widgetsOf(pageBody);
    const rowOfLines = { declaredItemPath: 'lines.items', itemPath: 'lines.0', index: 0 };
    expect(widgets.map((placed) => placed.rows)).toStrictEqual([
      [],
      [rowOfLines],
      [rowOfLines],
      [rowOfLines],
      [rowOfLines],
      [rowOfLines],
    ]);
  });

  it('gives no row for a repeater in the row of a repeater whose path has a fault', () => {
    const template = { kind: 'layout', type: 'grid', children: [] };
    const inner = { kind: 'input', type: 'repeater', path: 'taxes', props: { template } };
    const rowTemplate = { kind: 'layout', type: 'grid', children: [inner] };
    const { pageBody } = decode({
      body: [{ kind: 'input', type: 'repeater', path: '', props: { template: rowTemplate } }],
    });
    const widgets = pageBody === undefined ? [] : widgetsOf(pageBody);
    expect(widgets.map((placed) => placed.rows)).toStrictEqual([[], [], [], []]);
  });

  it('starts each pointer at the base pointer', () => {
    const { pageBody } = decode(PAGE_BODY);
    const widgets = pageBody === undefined ? [] : widgetsOf(pageBody, '/pages/home');
    expect(widgets.slice(0, 3).map((placed) => placed.pointer)).toStrictEqual([
      '/pages/home/body/0',
      '/pages/home/body/1',
      '/pages/home/body/1/children/0',
    ]);
  });

  it('gives an empty list for an empty body', () => {
    expect(widgetsOf({ body: [] })).toStrictEqual([]);
  });
});
