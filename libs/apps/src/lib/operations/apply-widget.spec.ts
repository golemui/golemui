import { describe, expect, it } from 'vitest';
import type { ValidateAppDocumentOptions } from '../validate/validate-app-document';
import { apply } from './apply-operations.spec.utils';
import type { Json } from './operations.spec.utils';
import { newDocument, OPTIONS } from './operations.spec.utils';

const PAGE = { page: 'pages.customer' };
const DIALOG = { dialog: 'dialogs.confirm' };
const OLD_OUTLINE = 'name buttons(- save) phones(phoneRow(phones.items.number))';

const heading = (uid: string): Json => ({ kind: 'display', type: 'heading', uid });
const grid = (uid: string, children?: Json[]): Json => ({
  kind: 'layout',
  type: 'grid',
  uid,
  ...(children === undefined ? {} : { children }),
});
const upsert = (widget: Json, position: Json = {}): Json => ({
  op: 'upsertWidget',
  ...PAGE,
  widget,
  ...position,
});
const removeWidget = (uid: string): Json => ({ op: 'removeWidget', ...PAGE, uid });
const setProps = (uid: string, props: Json): Json => ({ op: 'setProps', ...PAGE, uid, props });

/** The names of widgets, each with the ones inside it. `-` is a widget with no name. */
function outlineOf(widgets: Json[]): string {
  return widgets
    .map((widget) => {
      const inside = widget.children ?? (widget.props?.template ? [widget.props.template] : []);
      const name = widget.uid ?? widget.path ?? '-';
      return inside.length === 0 ? name : `${name}(${outlineOf(inside)})`;
    })
    .join(' ');
}

const bodyOf = (document: Json): Json[] => document.pages.customer.body;

/** Applies a batch that must be accepted, and gives the body of the page. */
function acceptedBody(operations: Json[], document = newDocument()): Json[] {
  const result = apply(document, operations);
  expect(result.issues).toEqual([]);
  return bodyOf(result.value);
}

/** Applies one operation that must be refused by itself, and gives its only issue. */
function refusalOf(operation: Json, document = newDocument()): Json {
  const { ok, issues } = apply(document, [operation]);
  expect(ok).toBe(false);
  expect(issues).toHaveLength(1);
  expect(issues[0]).toMatchObject({ severity: 'error', pathIn: 'operations', operation: 0 });
  return issues[0];
}

/** The catalog of the specs, with two more props of a repeater. */
function catalogWithRepeaterProps(): Json {
  const catalog: Json = structuredClone(OPTIONS.catalog);
  catalog.repeater.props = {
    first: { type: 'string' },
    ...catalog.repeater.props,
    last: { type: 'string' },
  };
  return catalog;
}

describe('upsertWidget with a new widget', () => {
  it.each<[string, Json, string]>([
    ['the end of the page', {}, 'name buttons(- save) phones(phoneRow(phones.items.number)) new'],
    [
      'the place after a widget',
      { after: 'name' },
      'name new buttons(- save) phones(phoneRow(phones.items.number))',
    ],
    [
      'the place before a widget',
      { before: 'name' },
      'new name buttons(- save) phones(phoneRow(phones.items.number))',
    ],
    [
      'the end of a layout',
      { parent: 'buttons' },
      'name buttons(- save new) phones(phoneRow(phones.items.number))',
    ],
    [
      'a place in a layout, with no `parent`',
      { before: 'save' },
      'name buttons(- new save) phones(phoneRow(phones.items.number))',
    ],
    [
      'a place in a layout, with its `parent`',
      { parent: 'buttons', after: 'save' },
      'name buttons(- save new) phones(phoneRow(phones.items.number))',
    ],
    [
      'the end of a row template',
      { parent: 'phoneRow' },
      'name buttons(- save) phones(phoneRow(phones.items.number new))',
    ],
    [
      'a place in a row template, beside an input that is named by its path',
      { before: 'phones.items.number' },
      'name buttons(- save) phones(phoneRow(new phones.items.number))',
    ],
  ])('puts it at %s', (_name, position, outline) => {
    expect(outlineOf(acceptedBody([upsert(heading('new'), position)]))).toBe(outline);
  });

  it('puts it into a dialog', () => {
    const { value } = apply(newDocument(), [
      { op: 'upsertWidget', ...DIALOG, widget: heading('question'), before: 'answers' },
    ]);

    expect(outlineOf(value.dialogs.confirm.body)).toBe('question answers(yes no)');
  });

  it('puts it into an empty page and into an empty layout', () => {
    const document = newDocument();
    document.pages.customer.body = [];

    const body = acceptedBody(
      [
        upsert(grid('box', [])),
        upsert(heading('a'), { parent: 'box' }),
        upsert(heading('b'), { before: 'a' }),
      ],
      document,
    );

    expect(outlineOf(body)).toBe('box(b a)');
  });

  it('writes the widget as the operation has it, also with widgets inside it', () => {
    const widget = grid('box', [heading('a'), grid('inner', [heading('b')])]);

    expect(acceptedBody([upsert(widget)]).at(-1)).toEqual(widget);
  });

  it('names an input with no uid by its path', () => {
    const input = { kind: 'input', type: 'textinput', path: 'email' };

    expect(outlineOf(acceptedBody([upsert(input), upsert(heading('a'), { after: 'email' })]))).toBe(
      `${OLD_OUTLINE} email a`,
    );
  });

  it('needs `children` for a new layout, and says that no widget has the name', () => {
    expect(refusalOf(upsert(grid('button')))).toMatchObject({
      code: 'MISSING_KEY',
      path: '/0/widget/children',
      message:
        'Missing required key "children" on widget "button". The page "customer" has no widget ' +
        'with that name, so the layout is new. Write "children": [] for an empty layout. Did you ' +
        'mean "buttons"?',
    });
    expect(refusalOf(upsert({ kind: 'layout', type: 'grid' }))).toMatchObject({
      code: 'MISSING_KEY',
      message:
        'Missing required key "children" on a widget. A widget with no "uid" is new. Write ' +
        '"children": [] for an empty layout.',
    });
  });

  it('refuses a `uid` of a layout that is no text before it asks for `children`', () => {
    expect(refusalOf(upsert({ kind: 'layout', type: 'grid', uid: ['buttons'] }))).toMatchObject({
      code: 'INVALID_TYPE',
      path: '/0/widget/uid',
      message: 'Invalid value of "uid" on a widget: expected a string, got an array of 1 item.',
    });
  });

  it('suggests only the name of a layout for a new layout and for a `parent`', () => {
    const document = newDocument();
    document.pages.customer.body.push({
      kind: 'action',
      type: 'button',
      uid: 'button',
      label: 'x',
    });
    const hint = 'Did you mean "buttons"?';

    expect(refusalOf(upsert(grid('buton')), document).message).toContain(hint);
    expect(refusalOf(upsert(heading('new'), { parent: 'buton' }), document).message).toContain(
      hint,
    );
    expect(refusalOf(upsert(heading('new'), { after: 'buton' }), document).message).toContain(
      'Did you mean "button"?',
    );
    // A repeater is no layout, and the message for its name says what to write.
    expect(refusalOf(upsert(heading('new'), { parent: 'phone' }), document).message).toContain(
      'Did you mean "phones"?',
    );
  });

  it('needs `children` for a layout inside the widget, also when the page has that layout', () => {
    for (const name of ['new', 'inner']) {
      const document = newDocument();
      bodyOf(document)[1].children.push(grid('inner', []));
      const widget = grid('buttons', [grid(name)]);
      expect(apply(document, [upsert(widget)]).issues).toMatchObject([
        { code: 'MISSING_KEY', pathIn: 'document', operation: 0 },
      ]);
    }
  });
});

describe('upsertWidget with a widget that the page has', () => {
  it('replaces it at its place, and removes each key that the operation does not send', () => {
    const document = newDocument();
    Object.assign(bodyOf(document)[0], { label: 'Name', include: { when: '$form.search' } });

    const body = acceptedBody(
      [upsert({ kind: 'input', type: 'textinput', path: 'name', label: 'Full name' })],
      document,
    );

    expect(outlineOf(body)).toBe(OLD_OUTLINE);
    expect(body[0]).toEqual({ kind: 'input', type: 'textinput', path: 'name', label: 'Full name' });
  });

  it.each<[string, Json, Json, string]>([
    ['to a later place of its list', heading('a'), { after: 'c' }, 'b c a box(d)'],
    ['to an earlier place of its list', heading('c'), { before: 'a' }, 'c a b box(d)'],
    ['before a later widget of its list', heading('a'), { before: 'c' }, 'b a c box(d)'],
    ['into a layout after it', heading('a'), { parent: 'box' }, 'b c box(d a)'],
    ['beside a widget of a layout', heading('b'), { before: 'd' }, 'a c box(b d)'],
    ['out of a layout', heading('d'), { after: 'a' }, 'a d b c box'],
    ['with the widgets inside it', grid('box'), { before: 'a' }, 'box(d) a b c'],
  ])('moves it %s', (_name, widget, position, outline) => {
    const document = newDocument();
    document.pages.customer.body = [
      heading('a'),
      heading('b'),
      heading('c'),
      grid('box', [heading('d')]),
    ];

    expect(outlineOf(acceptedBody([upsert(widget, position)], document))).toBe(outline);
  });

  it.each<[string, Json]>([
    ['with no position', {}],
    ['with `after` for the widget before it', { after: 'name' }],
    ['with `before` for the widget after it', { before: 'phones' }],
  ])('gives the same document for an equal widget at its own place, %s', (_name, position) => {
    const document = newDocument();
    const { children: _children, ...widget } = bodyOf(newDocument())[1];

    const result = apply(document, [upsert(widget, position)]);

    expect(result.value === document).toBe(true);
    expect(result.changes).toEqual([]);
  });

  it('moves nothing for `parent` alone when the layout has the widget already', () => {
    const document = newDocument();
    const first = { ...heading('first') };
    bodyOf(document)[1].children.unshift(first);

    const result = apply(document, [upsert(first, { parent: 'buttons' })]);

    expect(result.value === document).toBe(true);
    const changed = upsert({ ...first, props: { text: 'x' } }, { parent: 'buttons' });
    expect(outlineOf(acceptedBody([changed], document))).toBe(
      'name buttons(first - save) phones(phoneRow(phones.items.number))',
    );
  });

  it('keeps the list of the siblings as one object only when the widget stays equal', () => {
    const document = newDocument();
    const [, , phones] = bodyOf(document);

    const body = acceptedBody([upsert({ ...heading('extra') }, { after: 'name' })], document);

    expect(body.at(-1) === phones).toBe(true);
    expect(body === bodyOf(document)).toBe(false);
    const equalWidget = structuredClone(bodyOf(document)[0]);
    expect(acceptedBody([upsert(equalWidget)], document) === bodyOf(document)).toBe(true);
  });

  it('writes a widget with its keys in another order', () => {
    const { value, changes } = apply(newDocument(), [
      upsert({ type: 'textinput', kind: 'input', path: 'name', props: { hint: 'Full name' } }),
    ]);

    expect(Object.keys(bodyOf(value)[0])).toEqual(['type', 'kind', 'path', 'props']);
    expect(changes).toEqual([{ ...PAGE, uid: 'name', change: 'changed' }]);
  });
});

describe('upsertWidget with a widget that holds others', () => {
  it('keeps the children of a layout when the operation has no `children`', () => {
    const document = newDocument();
    const { children } = bodyOf(document)[1];

    const body = acceptedBody([upsert({ ...grid('buttons'), props: { gap: 2 } })], document);

    expect(outlineOf(body)).toBe(OLD_OUTLINE);
    expect(body[1].props).toEqual({ gap: 2 });
    expect(body[1].children === children).toBe(true);
  });

  it('replaces the children with a list, also with an empty one', () => {
    expect(outlineOf(acceptedBody([upsert(grid('buttons', []))]))).toBe(
      'name buttons phones(phoneRow(phones.items.number))',
    );
    expect(outlineOf(acceptedBody([upsert(grid('buttons', [heading('a')]))]))).toBe(
      'name buttons(a) phones(phoneRow(phones.items.number))',
    );
  });

  it('keeps the row template of a repeater when the operation has no template', () => {
    const repeater = { kind: 'input', type: 'repeater', path: 'phones' };
    const document = newDocument();
    const { template } = bodyOf(document)[2].props;

    for (const widget of [repeater, { ...repeater, label: 'Phones', props: {} }]) {
      const [, , phones] = acceptedBody([upsert(widget)], document);
      expect(phones).toEqual({ ...widget, props: { template } });
      expect(phones.props.template === template).toBe(true);
    }
  });

  it('replaces the children and the row template also when they are the first key', () => {
    const catalog = catalogWithRepeaterProps();
    const { uid, ...rest } = grid('buttons', [heading('a')]);
    const document = newDocument();
    const phones = document.pages.customer.body[2];
    phones.props = { first: 'a', template: phones.props.template };

    const { value } = apply(
      document,
      [
        upsert({ children: rest.children, uid, kind: 'layout', type: 'grid' }),
        upsert({
          kind: 'input',
          type: 'repeater',
          path: 'phones',
          props: { template: grid('row', []), first: 'b' },
        }),
      ],
      { catalog },
    );
    expect(outlineOf(bodyOf(value))).toBe('name buttons(a) phones(row)');
  });

  it('does not keep a row template for a widget that becomes a repeater', () => {
    const { issues } = apply(newDocument(), [
      upsert({ kind: 'input', type: 'repeater', path: 'name' }),
    ]);

    expect(issues).toMatchObject([
      { code: 'MISSING_KEY', path: '/pages/customer/body/0/props', operation: 0 },
    ]);
  });

  it('refuses a value in `children` that is no widget', () => {
    const { issues } = apply(newDocument(), [upsert(grid('box', [null, 'text', heading('a')]))]);

    expect(issues.map(({ code, path, operation }: Json) => [code, path, operation])).toEqual([
      ['INVALID_TYPE', '/pages/customer/body/3/children/0', 0],
      ['INVALID_TYPE', '/pages/customer/body/3/children/1', 0],
    ]);
  });

  it('refuses `props` of a repeater that is `null`', () => {
    const { ok, issues } = apply(newDocument(), [
      upsert({ kind: 'input', type: 'repeater', path: 'phones', props: null }),
    ]);

    expect(ok).toBe(false);
    expect(issues).toMatchObject([
      { code: 'INVALID_TYPE', path: '/pages/customer/body/2/props', operation: 0 },
    ]);
  });

  it('replaces the row template with a new one', () => {
    const template = grid('row', [{ kind: 'input', type: 'textinput', path: 'phones.items.kind' }]);
    const widget = { kind: 'input', type: 'repeater', path: 'phones', props: { template } };

    expect(outlineOf(acceptedBody([upsert(widget)]))).toBe(
      'name buttons(- save) phones(row(phones.items.kind))',
    );
  });

  it('changes and replaces the row template by its name', () => {
    const changed = acceptedBody([upsert({ ...grid('phoneRow'), props: { gap: 1 } })]);
    expect(outlineOf(changed)).toBe(OLD_OUTLINE);
    expect(changed[2].props.template.props).toEqual({ gap: 1 });

    const replaced = acceptedBody([upsert(grid('phoneRow', [heading('a')]))]);
    expect(outlineOf(replaced)).toBe('name buttons(- save) phones(phoneRow(a))');
  });

  it('writes into a kept child without a change of the old document', () => {
    const document = newDocument();

    const body = acceptedBody(
      [upsert({ ...grid('buttons'), props: { gap: 2 } }), setProps('save', { variant: 'x' })],
      document,
    );

    expect(body[1].children[1].props).toEqual({ variant: 'x' });
    expect(document).toEqual(newDocument());
  });

  it('does not lose the widgets of a layout that becomes another widget', () => {
    const button = { kind: 'action', type: 'button', uid: 'buttons', label: 'A' };

    expect(refusalOf(upsert(button))).toMatchObject({
      code: 'INVALID_VALUE',
      path: '/0/widget/kind',
      message:
        'Invalid value of "kind" on widget "buttons": expected "layout", got the string "action", ' +
        'because it is a layout with widgets inside it. Remove these widgets first, or use ' +
        'another name.',
    });
    expect(refusalOf(upsert({ type: 'grid', uid: 'buttons' }))).toMatchObject({
      code: 'MISSING_KEY',
      path: '/0/widget/kind',
    });
    const emptied = acceptedBody([upsert(grid('buttons', [])), upsert(button)]);
    expect(emptied[1]).toEqual(button);
    // One widget is enough.
    const batch = [upsert(grid('buttons', [heading('only')])), upsert(button)];
    expect(apply(newDocument(), batch).issues).toMatchObject([
      { code: 'INVALID_VALUE', path: '/1/widget/kind', operation: 1 },
    ]);
  });

  it('does not lose the row template of a repeater that becomes another widget', () => {
    expect(refusalOf(upsert({ kind: 'input', type: 'textinput', path: 'phones' }))).toMatchObject({
      code: 'INVALID_VALUE',
      path: '/0/widget/type',
      message:
        'Invalid value of "type" on widget "phones": expected "repeater", got the string ' +
        '"textinput", because it is a repeater with a row template. Remove the repeater first, ' +
        'or use another name.',
    });
    expect(refusalOf(upsert({ kind: 'input', path: 'phones' }))).toMatchObject({
      code: 'MISSING_KEY',
      path: '/0/widget/type',
    });
  });

  it('needs `children` for a widget that becomes a layout', () => {
    expect(refusalOf(upsert(grid('save')))).toMatchObject({
      code: 'MISSING_KEY',
      path: '/0/widget/children',
      message:
        'Missing required key "children" on widget "save". The widget with that name is no layout, ' +
        'and the operation replaces it. Write "children": [] for an empty layout.',
    });
    expect(outlineOf(acceptedBody([upsert(grid('save', [heading('a')]))]))).toBe(
      'name buttons(- save(a)) phones(phoneRow(phones.items.number))',
    );
  });

  it('refuses a name inside the widget that a widget outside it has', () => {
    expect(refusalOf(upsert(grid('box', [heading('a'), heading('save')])))).toMatchObject({
      code: 'DUPLICATE_NAME',
      path: '/0/widget/children/1/uid',
      message:
        'The page "customer" has the widget "save" already, outside the widget of the operation. ' +
        'To move it, leave it out here, and send an "upsertWidget" for it with "parent": "box". ' +
        'For a new widget, use another name.',
    });
    // A repeater cannot be a `parent`, so the message does not name it.
    const repeater = { kind: 'input', type: 'repeater', path: 'list' };
    expect(refusalOf(upsert({ ...repeater, props: { template: heading('save') } }))).toMatchObject({
      code: 'DUPLICATE_NAME',
      path: '/0/widget/props/template/uid',
      message: expect.stringContaining('send an "upsertWidget" for it with "parent". For a new'),
    });
    const input = { kind: 'input', type: 'textinput', path: 'name' };
    expect(refusalOf(upsert(grid('buttons', [input])))).toMatchObject({
      code: 'DUPLICATE_NAME',
      path: '/0/widget/children/0/path',
    });
  });

  it.each<[string, string, string, Json, string]>([
    [
      'the row template of a repeater',
      'box',
      'phoneRow',
      {},
      'It is the row template of a repeater, so it cannot move. Remove that repeater first, or use ' +
        'another name.',
    ],
    [
      'a layout around the replaced widget',
      'inner',
      'outer',
      {},
      'It is around the widget of the operation, so it cannot move into it. Use another name.',
    ],
    [
      'a layout around the new place',
      'box',
      'outer',
      { parent: 'inner' },
      'It is around the widget of the operation, so it cannot move into it. Use another name.',
    ],
  ])('gives no advice to move %s', (_name, name, nameInside, position, hint) => {
    const document = newDocument();
    document.pages.customer.body.push(grid('outer', [grid('inner', [])]));

    const operation = upsert(grid(name, [heading(nameInside)]), position);
    expect(refusalOf(operation, document)).toMatchObject({
      code: 'DUPLICATE_NAME',
      path: '/0/widget/children/0/uid',
      message:
        `The page "customer" has the widget "${nameInside}" already, outside the widget of the ` +
        `operation. ${hint}`,
    });
  });

  it('refuses a name that stands two times in the widget of one operation', () => {
    const message = (name: string) =>
      `The widget of the operation has the name "${name}" more than one time. Give each widget its ` +
      'own name.';

    const later = setProps('a', { text: 'x' });
    const { issues } = apply(newDocument(), [
      upsert(grid('box', [heading('a'), heading('a')])),
      later,
    ]);
    expect(issues).toHaveLength(1);
    expect(issues[0]).toMatchObject({
      code: 'DUPLICATE_NAME',
      path: '/0/widget/children/1/uid',
      operation: 0,
      message: message('a'),
    });
    expect(refusalOf(upsert(grid('box', [heading('box')])))).toMatchObject({
      code: 'DUPLICATE_NAME',
      path: '/0/widget/children/0/uid',
      message: message('box'),
    });
  });

  it('keeps the props that the operation sends beside a kept row template', () => {
    const catalog = catalogWithRepeaterProps();
    const document = newDocument();
    const phones = document.pages.customer.body[2];
    phones.props = { first: 'a', template: phones.props.template, last: 'b' };
    const props = { first: 'new', last: 'b' };

    const { value, changes } = apply(
      document,
      [upsert({ kind: 'input', type: 'repeater', path: 'phones', props })],
      { catalog },
    );
    expect(Object.entries(bodyOf(value)[2].props)).toEqual([
      ['first', 'new'],
      ['template', phones.props.template],
      ['last', 'b'],
    ]);
    expect(changes).toEqual([{ ...PAGE, uid: 'phones', change: 'changed' }]);
  });

  it.each<[string, Json]>([
    ['display', { type: 'heading', uid: 'title', props: { text: 'x' } }],
    ['action', { type: 'button', uid: 'cancel', label: 'Cancel' }],
    ['input', { type: 'textinput', path: 'mail', label: 'Mail' }],
  ])('repairs a widget of the kind `%s` that has `children` by mistake', (kind, keys) => {
    const document = newDocument();
    const widget = { kind, ...keys };
    document.pages.customer.body.push({ ...widget, children: [heading('lost')] });

    expect(acceptedBody([upsert(widget)], document).at(-1)).toEqual(widget);
  });

  it('accepts a name inside the widget that stands inside the replaced one', () => {
    const save = { kind: 'action', type: 'button', uid: 'save', label: 'Save' };

    expect(outlineOf(acceptedBody([upsert(grid('buttons', [grid('inner', [save])]))]))).toBe(
      'name buttons(inner(save)) phones(phoneRow(phones.items.number))',
    );
  });
});

describe('upsertWidget with a wrong position', () => {
  const box = grid('buttons');

  it.each<[string, Json, string, string, string]>([
    [
      '`after` with a name that the page does not have',
      upsert(heading('new'), { after: 'nam' }),
      'UNKNOWN_WIDGET',
      '/0/after',
      'Unknown widget "nam" in operation "upsertWidget". The page "customer" has no widget with ' +
        'that name. The name of a widget is its uid, and the name of an input with no uid is its ' +
        'path. Did you mean "name"?',
    ],
    [
      '`before` with a name that the page does not have',
      upsert(heading('new'), { before: 'title' }),
      'UNKNOWN_WIDGET',
      '/0/before',
      '"title"',
    ],
    [
      '`parent` with a name that the page does not have',
      upsert(heading('new'), { parent: 'box' }),
      'UNKNOWN_WIDGET',
      '/0/parent',
      '"box"',
    ],
    [
      'a sibling that is no child of `parent`',
      upsert(heading('new'), { parent: 'buttons', after: 'name' }),
      'INVALID_POSITION',
      '/0/after',
      'The widget "name" is no child of "buttons". Name a child of it, or leave out "parent".',
    ],
    [
      'a sibling in a layout that is not inside `parent`',
      upsert(heading('new'), { parent: 'phoneRow', before: 'save' }),
      'INVALID_POSITION',
      '/0/before',
      'The widget "save" is no child of "phoneRow".',
    ],
    [
      'a `parent` that is no layout',
      upsert(heading('new'), { parent: 'save' }),
      'INVALID_POSITION',
      '/0/parent',
      'The widget "save" is no layout, so it has no children.',
    ],
    [
      'a `parent` that is a repeater',
      upsert(heading('new'), { parent: 'phones' }),
      'INVALID_POSITION',
      '/0/parent',
      'For a repeater, name its row template.',
    ],
    [
      '`after` with the widget itself',
      upsert(box, { after: 'buttons' }),
      'INVALID_POSITION',
      '/0/after',
      'The value of "after" names the widget itself of the operation, "buttons". Name a widget ' +
        'outside "buttons".',
    ],
    [
      '`parent` with the widget itself',
      upsert(box, { parent: 'buttons' }),
      'INVALID_POSITION',
      '/0/parent',
      'names the widget itself',
    ],
    [
      '`before` with a widget inside the widget',
      upsert(box, { before: 'save' }),
      'INVALID_POSITION',
      '/0/before',
      'names a widget inside the widget of the operation, "save"',
    ],
    [
      '`after` with a row template',
      upsert(heading('new'), { after: 'phoneRow' }),
      'INVALID_POSITION',
      '/0/after',
      'The widget "phoneRow" is the row template of a repeater, so no widget can stand beside it.',
    ],
    [
      'a row template that moves with `before`',
      upsert(grid('phoneRow'), { before: 'name' }),
      'INVALID_POSITION',
      '/0/before',
      'so it cannot move. Leave out "before".',
    ],
    [
      'a row template that moves with `parent`',
      upsert(grid('phoneRow'), { parent: 'buttons' }),
      'INVALID_POSITION',
      '/0/parent',
      'so it cannot move. Leave out "parent".',
    ],
  ])('refuses %s', (_name, operation, code, path, message) => {
    const issue = refusalOf(operation);

    expect(issue).toMatchObject({ code, path });
    expect(issue.message).toContain(message);
  });

  it('speaks of a row template only for a `parent` that is a repeater', () => {
    expect(refusalOf(upsert(heading('new'), { parent: 'save' })).message).toBe(
      'The widget "save" is no layout, so it has no children.',
    );
  });

  it('refuses a sibling that is deeper than a child of `parent`', () => {
    const document = newDocument();
    bodyOf(document)[1].children.push(grid('inner', [heading('deep')]));

    expect(
      refusalOf(upsert(heading('new'), { parent: 'buttons', after: 'deep' }), document),
    ).toMatchObject({ code: 'INVALID_POSITION', path: '/0/after' });
  });

  it('reads the position before it reads the content of the widget', () => {
    expect(refusalOf(upsert(grid('new'), { after: 'nam' })).path).toBe('/0/after');
  });

  it('knows the widgets that an earlier operation of the batch added and removed', () => {
    const batch = [
      upsert(grid('box', [])),
      upsert(heading('a'), { parent: 'box' }),
      removeWidget('save'),
      upsert(heading('b'), { after: 'save' }),
    ];

    expect(apply(newDocument(), batch).issues).toMatchObject([
      { code: 'UNKNOWN_WIDGET', path: '/3/after', operation: 3 },
    ]);
  });
});

describe('removeWidget', () => {
  it('removes a widget with everything inside it', () => {
    expect(outlineOf(acceptedBody([removeWidget('buttons')]))).toBe(
      'name phones(phoneRow(phones.items.number))',
    );
    expect(outlineOf(acceptedBody([removeWidget('phones')]))).toBe('name buttons(- save)');
    expect(outlineOf(acceptedBody([removeWidget('phones.items.number')]))).toBe(
      'name buttons(- save) phones(phoneRow)',
    );
  });

  it('does not remove a row template', () => {
    expect(refusalOf(removeWidget('phoneRow'))).toMatchObject({
      code: 'INVALID_POSITION',
      path: '/0/uid',
      message:
        'The widget "phoneRow" is the row template of a repeater, so it cannot be removed. Remove ' +
        'the repeater, or send another "props.template" for it with "upsertWidget".',
    });
  });

  it('refuses a name that the page does not have, also when another page has it', () => {
    expect(refusalOf(removeWidget('title'))).toMatchObject({
      code: 'UNKNOWN_WIDGET',
      path: '/0/uid',
    });
    expect(refusalOf(removeWidget('path')).message).not.toContain('Did you mean');
  });
});

describe('setProps', () => {
  it('writes the given props and keeps the other ones', () => {
    const body = acceptedBody([setProps('name', { size: 'small' })]);

    expect(body[0]).toEqual({
      kind: 'input',
      type: 'textinput',
      path: 'name',
      props: { hint: 'Full name', size: 'small' },
    });
  });

  it('writes a prop for one state', () => {
    const document = newDocument();
    document.pages.customer.states = { compact: '$form.search' };

    const body = acceptedBody([setProps('name', { 'hint.compact': 'Name' })], document);

    expect(body[0].props).toEqual({
      hint: 'Full name',
      'hint.compact': 'Name',
    });
  });

  it('writes two props of a widget with no `props`', () => {
    const document = newDocument();
    delete bodyOf(document)[0].props;
    const props = { hint: 'x', size: 'small' };

    expect(acceptedBody([setProps('name', props)], document)[0].props).toEqual(props);
  });

  it('writes the first prop of a widget with no `props`', () => {
    expect(acceptedBody([setProps('save', { variant: 'x' })])[1].children[1].props).toEqual({
      variant: 'x',
    });
  });

  it('removes a prop with `null`', () => {
    expect(acceptedBody([setProps('name', { hint: null, size: 'large' })])[0].props).toEqual({
      size: 'large',
    });
  });

  it('removes a prop of a repeater beside its row template', () => {
    const document = newDocument();
    document.pages.customer.body[2].props.first = 'a';
    const operations = [setProps('phones', { first: null })];

    const { value } = apply(document, operations, { catalog: catalogWithRepeaterProps() });
    expect(Object.keys(bodyOf(value)[2].props)).toEqual(['template']);
  });

  it('writes a value that has only another order of its keys', () => {
    const catalog = catalogWithRepeaterProps();
    catalog.heading.props.style = { type: 'object' };
    const document = newDocument();
    const style = { size: 1, color: 'red' };
    document.pages.customer.body.push({ ...heading('title'), props: { style } });
    const newStyle = { color: 'red', size: 1 };

    const { value, changes } = apply(document, [setProps('title', { style: newStyle })], {
      catalog,
    });
    expect(Object.keys(bodyOf(value)[3].props.style)).toEqual(['color', 'size']);
    expect(changes).toEqual([{ ...PAGE, uid: 'title', change: 'changed' }]);
  });

  it('refuses `null` for a prop that the widget does not have', () => {
    expect(refusalOf(setProps('name', { hnt: null }))).toMatchObject({
      code: 'UNKNOWN_PATH',
      path: '/0/props/hnt',
      message:
        'The widget "name" has no prop "hnt", so nothing can be removed. Did you mean "hint"?',
    });
    expect(refusalOf(setProps('save', { variant: null }))).toMatchObject({
      code: 'UNKNOWN_PATH',
      path: '/0/props/variant',
    });
    expect(refusalOf(setProps('name', { toString: null })).code).toBe('UNKNOWN_PATH');
  });

  it.each<[string, string, Json]>([
    ['no prop', 'name', {}],
    ['a prop that is equal', 'name', { hint: 'Full name' }],
    ['no prop for a widget with no `props`', 'save', {}],
  ])('gives the same document for %s', (_name, uid, props) => {
    const document = newDocument();
    const result = apply(document, [setProps(uid, props)]);

    expect(result.value === document).toBe(true);
    expect(result.changes).toEqual([]);
  });

  it('writes the row template of a repeater, and does not remove it', () => {
    const [, , phones] = acceptedBody([setProps('phones', { template: grid('row', []) })]);
    expect(phones.props.template).toEqual(grid('row', []));

    expect(refusalOf(setProps('phones', { template: null }))).toMatchObject({
      code: 'INVALID_POSITION',
      path: '/0/props/template',
    });
  });

  it('says which operation wrote the first prop beside a missing one', () => {
    const catalog = catalogWithRepeaterProps();
    catalog.heading.props.more = { type: 'string' };
    catalog.heading.required = ['text'];
    const document = newDocument();
    document.pages.customer.body.push(heading('title'));

    const { issues } = apply(document, [setProps('title', { more: 'x' })], { catalog });
    expect(issues.filter(({ uid }: Json) => uid === 'title')).toMatchObject([
      { code: 'MISSING_KEY', path: '/pages/customer/body/3/props/text', operation: 0 },
    ]);
  });

  it('says which operation removed a prop that the widget needs', () => {
    const document = newDocument();
    const options: ValidateAppDocumentOptions = {
      catalog: {
        heading: {
          kind: 'display',
          events: [],
          props: { text: { type: 'string' } },
          required: ['text'],
        },
      },
    };
    document.pages = { customers: { path: '/', body: [document.pages.customers.body[0]] } };
    document.dialogs = {};
    document.handlers = {};
    document.sources = {};

    const { issues } = apply(
      document,
      [{ op: 'setProps', page: 'pages.customers', uid: 'title', props: { text: null } }],
      options,
    );

    expect(issues).toMatchObject([{ code: 'MISSING_KEY', operation: 0, uid: 'title' }]);
  });
});

describe('an operation on a page or a widget with a wrong form', () => {
  it.each<[string, (document: Json) => void, string]>([
    [
      'a `body` that is a text',
      (document) => {
        document.pages.customer.body = 'none';
      },
      'The "body" of the page "customer" is the string "none" and no list, so no operation can ' +
        'name a widget of it. Write the whole page first.',
    ],
    [
      'no `body`',
      (document) => {
        delete document.pages.customer.body;
      },
      'The "body" of the page "customer" is ',
    ],
    [
      'a page that is a text',
      (document) => {
        document.pages.customer = 'none';
      },
      'The page "customer" is the string "none" and no object',
    ],
  ])('refuses %s', (_name, change, message) => {
    const document = newDocument();
    change(document);

    for (const operation of [upsert(heading('a')), removeWidget('name'), setProps('name', {})]) {
      const issue = refusalOf(operation, document);
      expect(issue).toMatchObject({ code: 'INVALID_TYPE', path: '/0/page' });
      expect(issue.message).toContain(message);
    }
  });

  it('refuses `setProps` for a widget whose `props` is a text, and `upsertWidget` repairs it', () => {
    const document = newDocument();
    bodyOf(document)[0].props = 'none';

    expect(refusalOf(setProps('name', { hint: 'x' }), document)).toMatchObject({
      code: 'INVALID_TYPE',
      path: '/0/uid',
      message:
        'The "props" of the widget "name" is the string "none" and no object, so no prop can be ' +
        'written. Send the whole widget with "upsertWidget".',
    });
    const repair = upsert({ kind: 'input', type: 'textinput', path: 'name' });
    expect(outlineOf(acceptedBody([repair], document))).toBe(OLD_OUTLINE);
  });

  it('refuses a `parent` whose `children` is a text, and a new list repairs it', () => {
    const document = newDocument();
    bodyOf(document)[1].children = 'none';

    expect(refusalOf(upsert(heading('a'), { parent: 'buttons' }), document)).toMatchObject({
      code: 'INVALID_POSITION',
      path: '/0/parent',
      message:
        'The "children" of the layout "buttons" is the string "none" and no list. Write the ' +
        'whole layout first, with "children".',
    });
    expect(outlineOf(acceptedBody([upsert(grid('buttons', [heading('a')]))], document))).toBe(
      'name buttons(a) phones(phoneRow(phones.items.number))',
    );
  });

  it('finds the widgets beside a value that is no widget', () => {
    const document = newDocument();
    bodyOf(document).unshift(null, 7, ['a']);

    expect(apply(document, [setProps('name', { hint: 'x' })]).issues[0]).toMatchObject({
      pathIn: 'document',
    });
    expect(refusalOf(setProps('nam', { hint: 'x' }), document).message).toContain(
      'Did you mean "name"?',
    );
  });
});

describe('an operation that names a page, a dialog or a widget wrongly', () => {
  it('refuses a dialog of a document with no dialogs', () => {
    const { dialogs, ...document } = newDocument();
    expect(dialogs).toBeDefined();

    expect(refusalOf({ op: 'removeWidget', ...DIALOG, uid: 'yes' }, document)).toMatchObject({
      code: 'UNKNOWN_DIALOG',
      path: '/0/dialog',
    });
  });

  it('refuses a page and a dialog that the document does not have', () => {
    expect(refusalOf({ op: 'removeWidget', page: 'pages.custmer', uid: 'name' })).toMatchObject({
      code: 'UNKNOWN_PAGE',
      path: '/0/page',
    });
    const unknownDialog = { op: 'removeWidget', dialog: 'dialogs.confirmDelete', uid: 'name' };
    expect(refusalOf(unknownDialog)).toMatchObject({ code: 'UNKNOWN_DIALOG', path: '/0/dialog' });
    expect(refusalOf({ op: 'removeWidget', page: 'pages.custmer', uid: 'name' }).message).toContain(
      'Did you mean',
    );
  });

  it('says in which operation the unknown name is', () => {
    const operations = [
      removeWidget('nobody'),
      setProps('nobody', {}),
      upsert(heading('new'), { parent: 'nobody' }),
      upsert(heading('new'), { after: 'nobody' }),
    ];
    for (const operation of operations) {
      expect(refusalOf(operation).message).toContain(
        `Unknown widget "nobody" in operation "${operation.op}". The page "customer" has no widget`,
      );
    }
    expect(refusalOf({ op: 'setProps', page: 'pages.x', uid: 'name', props: {} }).message).toBe(
      'Unknown page "x" in operation "setProps". Pages: "customers", "customer".',
    );
  });

  it('refuses a name with the prefix of a page', () => {
    expect(refusalOf(removeWidget('pages.customer.name')).code).toBe('UNKNOWN_WIDGET');
  });

  it('refuses a name that two widgets have, for each key that names a widget', () => {
    const document = newDocument();
    bodyOf(document)[1].children[0].uid = 'name';
    const message =
      'The page "customer" has more than one widget with the name "name", so no operation can ' +
      'name one of them. Replace the whole "body" of the page "customer", and give each widget ' +
      'its own name.';

    const operations: [Json, string][] = [
      [removeWidget('name'), '/0/uid'],
      [setProps('name', { text: 'x' }), '/0/uid'],
      [upsert(heading('name')), '/0/widget/uid'],
      [upsert({ kind: 'input', type: 'textinput', path: 'name' }), '/0/widget/path'],
      [upsert(heading('new'), { after: 'name' }), '/0/after'],
      [upsert(heading('new'), { before: 'name' }), '/0/before'],
      [upsert(heading('new'), { parent: 'name' }), '/0/parent'],
    ];
    for (const [operation, path] of operations) {
      expect(refusalOf(operation, document)).toMatchObject({
        code: 'DUPLICATE_NAME',
        path,
        message,
      });
    }
  });
});

describe('the operation of an error that the validator finds', () => {
  it('is the `move` of the page for a part that an `upsertWidget` keeps', () => {
    const document = newDocument();
    const wrong = { ...heading('wrong'), props: { text: 7 } };
    document.pages.customers.body.push(grid('box', [wrong]));
    const upsertOfBox = (page: string) => ({
      ...upsert({ ...grid('box'), props: { gap: 'large' } }),
      page,
    });
    const move = { op: 'move', from: '/pages/customers', path: '/pages/list' };
    const operationsOf = (operations: Json[]) =>
      apply(document, operations)
        .issues.filter(({ path }: Json) => path.endsWith('/children/0/props/text'))
        .map(({ operation }: Json) => operation);

    expect(operationsOf([upsertOfBox('pages.customers'), move])).toEqual([1]);
    expect(operationsOf([move, upsertOfBox('pages.list')])).toEqual([0]);
    expect(operationsOf([upsertOfBox('pages.customers')])).toEqual([undefined]);
  });

  it('is the `copy` of the page for a new part of the copy that moves later', () => {
    const wrong = { ...heading('wrong'), props: { text: 7 } };
    const { issues } = apply(newDocument(), [
      upsert(grid('box', [wrong])),
      { op: 'copy', from: '/pages/customer', path: '/pages/second' },
      { ...upsert(grid('box'), { before: 'name' }), page: 'pages.second' },
    ]);

    expect(
      issues
        .filter(({ path }: Json) => path.endsWith('/children/0/props/text'))
        .map(({ page, operation }: Json) => [page, operation]),
    ).toEqual([
      ['pages.customer', 0],
      ['pages.second', 1],
    ]);
  });

  it('is none for an old error in a part that two operations keep, one inside the other', () => {
    const document = newDocument();
    const wrong = { ...heading('wrong'), props: { text: 7 } };
    document.pages.customer.body.push(grid('outer', [grid('inner', [wrong])]));
    const withProps = (uid: string) => upsert({ ...grid(uid), props: { gap: 'large' } });

    for (const uids of [
      ['outer', 'inner'],
      ['inner', 'outer'],
    ]) {
      const { issues } = apply(document, uids.map(withProps));
      const [issue] = issues.filter(({ path }: Json) => path.endsWith('/props/text'));
      expect(issue).toMatchObject({ code: 'INVALID_TYPE', uid: 'wrong' });
      expect(issue).not.toHaveProperty('operation');
    }
  });

  it('is none for an old error in a row template that two operations keep', () => {
    const document = newDocument();
    const repeater = bodyOf(document)[2];
    repeater.props.template.children[0].props = { hnt: 'x' };
    // The first operation removes this prop, so it writes new `props` around the row template.
    repeater.props.first = 'x';

    const { issues } = apply(document, [
      upsert({ kind: 'input', type: 'repeater', path: 'phones', label: 'Phones' }),
      upsert({ ...grid('phoneRow'), props: { gap: 5 } }),
    ]);
    expect(issues).toMatchObject([{ code: 'UNKNOWN_KEY', uid: 'phones.items.number' }]);
    expect(issues[0]).not.toHaveProperty('operation');
  });

  it('is the operation that moved the outer layout when another one keeps the part inside', () => {
    const document = newDocument();
    const wrong = { ...heading('wrong'), props: { text: 7 } };
    bodyOf(document).push(grid('outer', [grid('inner', [wrong])]));

    const move = upsert(grid('outer'), { before: 'name' });
    const change = upsert({ ...grid('inner'), props: { gap: 5 } });

    for (const operations of [
      [move, change],
      [change, move],
    ]) {
      expect(apply(document, operations).issues).toMatchObject([
        { code: 'INVALID_TYPE', uid: 'wrong', operation: operations.indexOf(move) },
      ]);
    }
  });

  it('is the operation that moved the layout around an old error', () => {
    const document = newDocument();
    const wrong = { ...heading('wrong'), props: { text: 7 } };
    document.pages.customer.body.push(grid('box', [wrong]));

    const { issues } = apply(document, [upsert(grid('box'), { before: 'name' })]);
    expect(issues.map(({ path, operation }: Json) => [path, operation])).toEqual([
      ['/pages/customer/body/0/children/0/props/text', 0],
    ]);
  });

  it('is the last move of a layout that an earlier operation moved inside another one', () => {
    const document = newDocument();
    const wrong = { ...heading('wrong'), props: { text: 7 } };
    document.pages.customer.body.push(grid('outer', [grid('inner', [wrong])]));

    const { issues } = apply(document, [
      upsert(grid('outer'), { before: 'name' }),
      upsert(grid('inner'), { before: 'outer' }),
    ]);
    expect(issues.map(({ path, operation }: Json) => [path, operation])).toEqual([
      ['/pages/customer/body/0/children/0/props/text', 1],
    ]);
  });

  it('is the operation that brought the widget, also after a later move of it', () => {
    const wrong = { ...heading('wrong'), props: { text: 7 } };

    const { issues } = apply(newDocument(), [
      upsert(grid('box', [wrong])),
      upsert(grid('box'), { before: 'name' }),
    ]);
    expect(issues.map(({ path, operation }: Json) => [path, operation])).toEqual([
      ['/pages/customer/body/0/children/0/props/text', 0],
    ]);
  });

  it('is the last operation of the ones that made the number of children wrong', () => {
    const document = newDocument();
    document.pages.customer.body.push(grid('box', [heading('a'), heading('b')]));

    const { issues } = apply(document, [
      removeWidget('a'),
      upsert({ kind: 'layout', type: 'split', uid: 'box' }),
    ]);
    expect(issues.map(({ path, operation }: Json) => [path, operation])).toEqual([
      ['/pages/customer/body/3/children', 1],
    ]);
  });

  it('is the operation that removed a child of a row template that an earlier one kept', () => {
    const document = newDocument();
    const template = { ...grid('row', [heading('a'), heading('b')]), type: 'split' };
    bodyOf(document)[2].props.template = template;

    expect(
      apply(document, [
        upsert({ kind: 'input', type: 'repeater', path: 'phones', label: 'Phones' }),
        removeWidget('a'),
      ]).issues,
    ).toMatchObject([
      { path: '/pages/customer/body/2/props/template/children', uid: 'row', operation: 1 },
    ]);
  });

  it('is none for an old error in a child that the layout keeps', () => {
    const document = newDocument();
    bodyOf(document)[1].children[1].props = { varant: 'x' };

    const { issues } = apply(document, [upsert({ ...grid('buttons'), props: { gap: 'x' } })]);

    expect(issues).toMatchObject([
      { code: 'INVALID_TYPE', path: '/pages/customer/body/1/props/gap', operation: 0 },
      { code: 'UNKNOWN_KEY', path: '/pages/customer/body/1/children/1/props/varant', uid: 'save' },
    ]);
    expect(issues[1]).not.toHaveProperty('operation');
  });

  it('is none for an old error in a row template that the repeater keeps', () => {
    const document = newDocument();
    bodyOf(document)[2].props.template.children[0].props = { hnt: 'x' };

    const { issues } = apply(document, [
      upsert({ kind: 'input', type: 'repeater', path: 'phones', label: 'Phones' }),
    ]);

    expect(issues).toMatchObject([{ code: 'UNKNOWN_KEY', uid: 'phones.items.number' }]);
    expect(issues[0]).not.toHaveProperty('operation');
  });

  it('is the operation that removed one of the two children of a `split`', () => {
    const { issues } = apply(newDocument(), [
      { op: 'test', path: '/start', value: 'pages.customers' },
      { op: 'removeWidget', ...DIALOG, uid: 'no' },
    ]);

    expect(issues).toMatchObject([
      { operation: 1, path: '/dialogs/confirm/body/0/children', uid: 'answers' },
    ]);
  });

  it('is the operation that gave a layout a type which needs other children', () => {
    const document = newDocument();
    bodyOf(document)[1].children.pop();

    expect(
      apply(document, [upsert({ kind: 'layout', type: 'split', uid: 'buttons' })]).issues,
    ).toMatchObject([{ path: '/pages/customer/body/1/children', operation: 0 }]);
  });

  it('is the last operation that wrote the widget or the prop', () => {
    const { issues } = apply(newDocument(), [
      upsert({ ...heading('new'), props: { text: 1 } }),
      setProps('name', { hint: 2 }),
      setProps('new', { text: 3 }),
      upsert({ ...heading('other'), props: { text: 4 } }, { before: 'name' }),
    ]);

    expect(issues.map(({ uid, operation }: Json) => [uid, operation])).toEqual([
      ['other', 3],
      ['name', 1],
      ['new', 2],
    ]);
  });
});
