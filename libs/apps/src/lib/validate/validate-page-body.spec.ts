import { describe, expect, it } from 'vitest';
import type { AppCatalog, AppPropShape } from '../catalog/app-catalog';
import type { AppIssue, AppIssueCode } from '../issues/app-issue';
import { validatorIssueCodes } from '../issues/app-issue';
import type { ValidatePageBodyOptions } from './validate-page-body';
import { validatePageBody } from './validate-page-body';

const CATALOG: AppCatalog = {
  textinput: {
    kind: 'input',
    events: ['load', 'change', 'blur'],
    props: { placeholder: { type: 'string' }, maxLength: { type: 'integer', minimum: 1 } },
  },
  repeater: {
    kind: 'input',
    events: ['load', 'change'],
    props: { template: { type: 'object' }, addLabel: { type: 'string' } },
    required: ['template'],
  },
  button: {
    kind: 'action',
    events: ['load', 'click'],
    props: { variant: { enum: ['primary', 'secondary'] } },
  },
  heading: {
    kind: 'display',
    events: [],
    props: { text: { type: 'string' }, level: { type: 'integer', minimum: 1, maximum: 6 } },
    required: ['text'],
  },
  menu: {
    kind: 'display',
    events: ['click'],
    props: {
      items: { type: 'array', items: { $ref: '#/$defs/item' } },
      first: { $ref: '#/$defs/item' },
    },
    $defs: {
      item: {
        type: 'object',
        properties: {
          label: { type: 'string' },
          value: { type: 'string' },
          count: { type: 'integer' },
        },
        required: ['label'],
        additionalProperties: false,
      },
    },
  },
  grid: { kind: 'layout', events: [], props: {} },
  card: {
    kind: 'layout',
    events: [],
    props: { title: { type: 'string' }, subtitle: { type: 'string' } },
    dependentRequired: { subtitle: ['title'] },
  },
  // An entry with no `props` says nothing about the props of its type.
  custom: { kind: 'display', events: [] },
};

/** A catalog whose props are unions: a constant or a number, and two shapes of an object. */
const TOOLBAR_CATALOG: AppCatalog = {
  toolbar: {
    kind: 'display',
    events: [],
    props: {
      columns: { anyOf: [{ const: 'auto' }, { type: 'integer', minimum: 1 }] },
      items: {
        type: 'array',
        items: { anyOf: [{ $ref: '#/$defs/item' }, { $ref: '#/$defs/separator' }] },
      },
    },
    $defs: {
      item: {
        type: 'object',
        properties: { label: { type: 'string' }, value: { type: 'string' } },
        required: ['label', 'value'],
        additionalProperties: false,
      },
      separator: {
        type: 'object',
        properties: { separator: { const: true } },
        required: ['separator'],
        additionalProperties: false,
      },
    },
  },
};

const HOST_EVENTS = { saveStarted: {}, countriesNeeded: { events: ['load'] } };
const VALIDATORS = { string: {}, number: { rules: [] }, custom: { rules: ['vat', 'iban'] } };

const ALLOWED_TYPES =
  ' Allowed types: textinput, repeater, button, heading, menu, grid, card, custom.';
const UID_CHARACTERS = 'the characters A-Z, a-z, 0-9, "_" and "-" with a letter first';
const TWO_STATES = ' Declared states: "business", "private".';
const UNIQUE_NAME = 'A name is unique in a page.';
const ROW_TEMPLATE = ' The row template of a repeater is a layout widget.';
const DOT_PATH = 'keys joined by single dots, such as "address.city"';
const NO_FORBIDDEN_PART = 'a path with no part "__proto__", "constructor" or "prototype"';
const PATH_IS_NAME = ' An input with no uid has its path as its name,';
const WRITE_UID = ' Write a "uid" on this input.';
const ROW_PATH =
  ' An input in the row of a repeater has a path that starts with the path of the repeater and the key "items".';

type Options = Partial<ValidatePageBodyOptions>;

type WrongPageBody = {
  name: string;
  pageBody: unknown;
  options?: Options;
  issues: AppIssue[];
};

function issue(code: AppIssueCode, path: string, message: string): AppIssue {
  return { code, severity: 'error', message, path };
}

function validate(pageBody: unknown, options: Options = {}) {
  return validatePageBody(pageBody, { catalog: CATALOG, ...options });
}

function textinput(path: string, otherKeys: object = {}) {
  return { kind: 'input', type: 'textinput', path, ...otherKeys };
}

/** A button with the uid `save`. */
function button(otherKeys: object = {}) {
  return { kind: 'action', type: 'button', uid: 'save', ...otherKeys };
}

function heading(otherKeys: object = {}) {
  return { kind: 'display', type: 'heading', props: { text: 'Hello' }, ...otherKeys };
}

function custom(otherKeys: object = {}) {
  return { kind: 'display', type: 'custom', ...otherKeys };
}

function grid(children: unknown[], otherKeys: object = {}) {
  return { kind: 'layout', type: 'grid', children, ...otherKeys };
}

function repeater(path: string, rowWidgets: unknown[]) {
  return { kind: 'input', type: 'repeater', path, props: { template: grid(rowWidgets) } };
}

function repeaterWithTemplate(path: string, template: unknown) {
  return { kind: 'input', type: 'repeater', path, props: { template } };
}

/** A widget of `TOOLBAR_CATALOG` with the uid `tools`. */
function toolbar(props: object) {
  return { kind: 'display', type: 'toolbar', uid: 'tools', props };
}

const wrongTypes: WrongPageBody[] = [
  {
    name: 'a type that the catalog does not have, near a type of the catalog',
    pageBody: { body: [{ kind: 'display', type: 'headin', uid: 'title' }] },
    issues: [
      issue(
        'UNKNOWN_WIDGET_TYPE',
        '/body/0/type',
        `Unknown widget type "headin" on widget "title".${ALLOWED_TYPES} Did you mean "heading"?`,
      ),
    ],
  },
  {
    name: 'a type that is near no type of the catalog',
    pageBody: { body: [{ kind: 'layout', type: 'flex', children: [] }] },
    issues: [
      issue(
        'UNKNOWN_WIDGET_TYPE',
        '/body/0/type',
        `Unknown widget type "flex" on a widget.${ALLOWED_TYPES}`,
      ),
    ],
  },
  {
    name: 'a type with the name of a member of every object',
    pageBody: { body: [{ kind: 'display', type: 'toString' }] },
    issues: [
      issue(
        'UNKNOWN_WIDGET_TYPE',
        '/body/0/type',
        `Unknown widget type "toString" on a widget.${ALLOWED_TYPES}`,
      ),
    ],
  },
  {
    name: 'an unknown type: no rule of the catalog runs on its props and events',
    pageBody: {
      body: [
        {
          kind: 'display',
          type: 'gauge',
          uid: '1st',
          props: { anything: 1, 'title.missing': 'A text' },
          on: { spin: 'spinStarted', load: 'gaugeLoaded' },
        },
      ],
    },
    issues: [
      issue(
        'UNKNOWN_WIDGET_TYPE',
        '/body/0/type',
        `Unknown widget type "gauge" on widget "1st".${ALLOWED_TYPES}`,
      ),
      issue(
        'INVALID_VALUE',
        '/body/0/uid',
        `Invalid value of "uid" on widget "1st": expected ${UID_CHARACTERS}, got the string "1st".`,
      ),
      issue(
        'UNKNOWN_STATE',
        '/body/0/props/title.missing',
        'Unknown state "missing" in the key "title.missing" on the props of widget "1st". The page body declares no state.',
      ),
      issue(
        'HOST_EVENT_NOT_ALLOWED',
        '/body/0/on/load',
        'The event "load" of widget "1st" needs a host event that lists "load", and the host gave no list of its events.',
      ),
    ],
  },
  {
    name: 'a type of the catalog that the host does not allow',
    options: { allowedWidgets: ['textinput', 'button'] },
    pageBody: { body: [{ kind: 'display', type: 'heading', props: { unknownProp: 1 } }] },
    issues: [
      issue(
        'WIDGET_TYPE_NOT_ALLOWED',
        '/body/0/type',
        'The widget type "heading" on a widget is not allowed. Allowed types: textinput, button.',
      ),
    ],
  },
  {
    name: 'an unknown type, when the host allows some types: the hint names only an allowed type',
    options: { allowedWidgets: ['textinput', 'button', 'button'] },
    pageBody: {
      body: [
        { kind: 'display', type: 'headin' },
        { kind: 'action', type: 'buton' },
      ],
    },
    issues: [
      issue(
        'UNKNOWN_WIDGET_TYPE',
        '/body/0/type',
        'Unknown widget type "headin" on a widget. Allowed types: textinput, button.',
      ),
      issue(
        'UNKNOWN_WIDGET_TYPE',
        '/body/1/type',
        'Unknown widget type "buton" on a widget. Allowed types: textinput, button. Did you mean "button"?',
      ),
    ],
  },
  {
    name: 'a widget, when the host allows no type',
    options: { allowedWidgets: [] },
    pageBody: { body: [heading()] },
    issues: [
      issue(
        'WIDGET_TYPE_NOT_ALLOWED',
        '/body/0/type',
        'The widget type "heading" on a widget is not allowed. No widget type is allowed.',
      ),
    ],
  },
  {
    name: 'an unknown type inside a layout and inside a row template',
    pageBody: {
      body: [
        grid([{ kind: 'display', type: 'gauge' }]),
        repeater('lines', [{ kind: 'display', type: 'gauge' }]),
      ],
    },
    issues: [
      issue(
        'UNKNOWN_WIDGET_TYPE',
        '/body/0/children/0/type',
        `Unknown widget type "gauge" on a widget.${ALLOWED_TYPES}`,
      ),
      issue(
        'UNKNOWN_WIDGET_TYPE',
        '/body/1/props/template/children/0/type',
        `Unknown widget type "gauge" on a widget.${ALLOWED_TYPES}`,
      ),
    ],
  },
  {
    name: 'a kind that differs from the kind of the type',
    pageBody: { body: [{ kind: 'display', type: 'button', uid: 'save' }] },
    issues: [
      issue(
        'INVALID_VALUE',
        '/body/0/kind',
        'Invalid value of "kind" on widget "save": expected "action", the kind of the widget type "button", got the string "display".',
      ),
    ],
  },
  {
    name: 'a row template with a type of another kind: the message does not ask for that kind',
    pageBody: {
      body: [repeaterWithTemplate('lines', { kind: 'layout', type: 'textinput', children: [] })],
    },
    issues: [
      issue(
        'INVALID_VALUE',
        '/body/0/props/template/kind',
        `Invalid value of "kind" on a widget: the widget type "textinput" has the kind "input".${ROW_TEMPLATE} Allowed layout types: grid, card. To show this widget in each row, put it into "children" of a layout widget.`,
      ),
    ],
  },
  {
    name: 'an unknown type of a row template: the list and the hint have only the layout types',
    pageBody: {
      body: [
        repeaterWithTemplate('lines', { kind: 'layout', type: 'gri', children: [] }),
        repeaterWithTemplate('notes', { kind: 'layout', type: 'repeter', children: [] }),
      ],
    },
    issues: [
      issue(
        'UNKNOWN_WIDGET_TYPE',
        '/body/0/props/template/type',
        `Unknown widget type "gri" on a widget.${ROW_TEMPLATE} Allowed layout types: grid, card. Did you mean "grid"?`,
      ),
      issue(
        'UNKNOWN_WIDGET_TYPE',
        '/body/1/props/template/type',
        `Unknown widget type "repeter" on a widget.${ROW_TEMPLATE} Allowed layout types: grid, card.`,
      ),
    ],
  },
  {
    name: 'a row template with a layout type that the host does not allow',
    options: { allowedWidgets: ['repeater', 'card', 'textinput'] },
    pageBody: {
      body: [repeaterWithTemplate('lines', { kind: 'layout', type: 'grid', children: [] })],
    },
    issues: [
      issue(
        'WIDGET_TYPE_NOT_ALLOWED',
        '/body/0/props/template/type',
        `The widget type "grid" on a widget is not allowed.${ROW_TEMPLATE} Allowed layout types: card.`,
      ),
    ],
  },
  {
    name: 'a row template, when the host allows no layout type',
    options: { allowedWidgets: ['repeater', 'textinput'] },
    pageBody: {
      body: [repeaterWithTemplate('lines', { kind: 'layout', type: 'grid', children: [] })],
    },
    issues: [
      issue(
        'WIDGET_TYPE_NOT_ALLOWED',
        '/body/0/props/template/type',
        `The widget type "grid" on a widget is not allowed.${ROW_TEMPLATE} No layout type is allowed.`,
      ),
    ],
  },
];

const wrongProps: WrongPageBody[] = [
  {
    name: 'a prop that the type does not have',
    pageBody: { body: [textinput('name', { props: { placeholdr: 'Your name' } })] },
    issues: [
      issue(
        'UNKNOWN_KEY',
        '/body/0/props/placeholdr',
        'Unknown key "placeholdr" on the props of widget "name". Allowed keys: placeholder, maxLength. Did you mean "placeholder"?',
      ),
    ],
  },
  {
    name: 'an unknown prop with a state suffix: the hint keeps the suffix',
    pageBody: {
      states: { compact: 'true' },
      body: [textinput('name', { props: { 'placeholdr.compact': 'Name' } })],
    },
    issues: [
      issue(
        'UNKNOWN_KEY',
        '/body/0/props/placeholdr.compact',
        'Unknown key "placeholdr.compact" on the props of widget "name". Allowed keys: placeholder, maxLength. Did you mean "placeholder.compact"?',
      ),
    ],
  },
  {
    name: 'a wrong prop of a repeater',
    pageBody: {
      body: [
        {
          kind: 'input',
          type: 'repeater',
          path: 'lines',
          props: { template: grid([]), addLabel: 5 },
        },
      ],
    },
    issues: [
      issue(
        'INVALID_TYPE',
        '/body/0/props/addLabel',
        'Invalid prop "addLabel" of widget "lines": expected a string, got the number 5.',
      ),
    ],
  },
  {
    name: 'a prop near `template` with a state suffix: no hint, because `template` takes no suffix',
    pageBody: {
      states: { compact: 'true' },
      body: [
        {
          kind: 'input',
          type: 'repeater',
          path: 'lines',
          props: { template: grid([]), 'templte.compact': 5, 'addLabl.compact': 'Add' },
        },
      ],
    },
    issues: [
      issue(
        'UNKNOWN_KEY',
        '/body/0/props/templte.compact',
        'Unknown key "templte.compact" on the props of widget "lines". Allowed keys: template, addLabel.',
      ),
      issue(
        'UNKNOWN_KEY',
        '/body/0/props/addLabl.compact',
        'Unknown key "addLabl.compact" on the props of widget "lines". Allowed keys: template, addLabel. Did you mean "addLabel.compact"?',
      ),
    ],
  },
  {
    name: 'a wrong name near `template` with no state suffix: the hint names `template`',
    pageBody: {
      body: [
        {
          kind: 'input',
          type: 'repeater',
          path: 'lines',
          props: { template: grid([]), templte: 5 },
        },
      ],
    },
    issues: [
      issue(
        'UNKNOWN_KEY',
        '/body/0/props/templte',
        'Unknown key "templte" on the props of widget "lines". Allowed keys: template, addLabel. Did you mean "template"?',
      ),
    ],
  },
  {
    name: 'the prop `template` on a type that is no repeater',
    pageBody: { body: [textinput('name', { props: { template: 5 } })] },
    issues: [
      issue(
        'UNKNOWN_KEY',
        '/body/0/props/template',
        'Unknown key "template" on the props of widget "name". Allowed keys: placeholder, maxLength.',
      ),
    ],
  },
  {
    name: 'a prop on a type with no props',
    pageBody: { body: [grid([], { props: { gap: 2 } })] },
    issues: [
      issue(
        'UNKNOWN_KEY',
        '/body/0/props/gap',
        'Unknown key "gap" on the props of a widget. The widget type "grid" has no props.',
      ),
    ],
  },
  {
    name: 'a prop value of a wrong type',
    pageBody: { body: [textinput('name', { props: { maxLength: 'many' } })] },
    issues: [
      issue(
        'INVALID_TYPE',
        '/body/0/props/maxLength',
        'Invalid prop "maxLength" of widget "name": expected an integer of 1 or more, got the string "many".',
      ),
    ],
  },
  {
    name: 'a prop value outside its limit',
    pageBody: { body: [textinput('name', { props: { maxLength: 0 } })] },
    issues: [
      issue(
        'INVALID_VALUE',
        '/body/0/props/maxLength',
        'Invalid prop "maxLength" of widget "name": expected an integer of 1 or more, got the number 0.',
      ),
    ],
  },
  {
    name: 'a prop key with a state suffix: its value has the shape of the prop',
    pageBody: {
      states: { compact: 'true' },
      body: [textinput('name', { props: { 'maxLength.compact': 0 } })],
    },
    issues: [
      issue(
        'INVALID_VALUE',
        '/body/0/props/maxLength.compact',
        'Invalid prop "maxLength.compact" of widget "name": expected an integer of 1 or more, got the number 0.',
      ),
    ],
  },
  {
    name: 'a wrong value inside a prop value',
    pageBody: {
      body: [{ kind: 'display', type: 'menu', props: { items: [{ label: 'A' }, { label: 3 }] } }],
    },
    issues: [
      issue(
        'INVALID_TYPE',
        '/body/0/props/items/1/label',
        'Invalid value at "/1/label" in prop "items" of a widget: expected a string, got the number 3.',
      ),
    ],
  },
  {
    name: 'a missing key inside a prop value',
    pageBody: {
      body: [{ kind: 'display', type: 'menu', props: { items: [{ value: 'a' }], first: {} } }],
    },
    issues: [
      issue(
        'MISSING_KEY',
        '/body/0/props/items/0/label',
        'Missing required key "label" on the value at "/0" in prop "items" of a widget.',
      ),
      issue(
        'MISSING_KEY',
        '/body/0/props/first/label',
        'Missing required key "label" on prop "first" of a widget.',
      ),
    ],
  },
  {
    name: 'an unknown key inside a prop value',
    pageBody: {
      body: [
        {
          kind: 'display',
          type: 'menu',
          props: { items: [{ label: 'A', valu: 'a' }], first: { label: 'A', valu: 'a' } },
        },
      ],
    },
    issues: [
      issue(
        'UNKNOWN_KEY',
        '/body/0/props/items/0/valu',
        'Unknown key "valu" on the value at "/0" in prop "items" of a widget. Allowed keys: label, value, count. Did you mean "value"?',
      ),
      issue(
        'UNKNOWN_KEY',
        '/body/0/props/first/valu',
        'Unknown key "valu" on prop "first" of a widget. Allowed keys: label, value, count. Did you mean "value"?',
      ),
    ],
  },
  {
    name: 'an unknown key inside a prop value that allows no key',
    options: {
      catalog: {
        panel: {
          kind: 'display',
          events: [],
          props: { style: { type: 'object', additionalProperties: false } },
        },
      },
    },
    pageBody: { body: [{ kind: 'display', type: 'panel', props: { style: { color: 'red' } } }] },
    issues: [
      issue(
        'UNKNOWN_KEY',
        '/body/0/props/style/color',
        'Unknown key "color" on prop "style" of a widget. It allows no key.',
      ),
    ],
  },
  {
    name: 'a text with a template and other text, for a prop that takes no text',
    pageBody: { body: [textinput('name', { props: { maxLength: '{{ $form.max }} px' } })] },
    issues: [
      issue(
        'INVALID_TYPE',
        '/body/0/props/maxLength',
        'Invalid prop "maxLength" of widget "name": expected an integer of 1 or more, got the string "{{ $form.max }} px". A text passes for a prop of another type only when it is exactly one {{ }}.',
      ),
    ],
  },
  {
    name: 'a text that is exactly one template inside a prop value: it is a plain text there',
    pageBody: {
      body: [
        {
          kind: 'display',
          type: 'menu',
          props: { items: [{ label: 'A', count: '{{ $form.count }}' }] },
        },
      ],
    },
    issues: [
      issue(
        'INVALID_TYPE',
        '/body/0/props/items/0/count',
        'Invalid value at "/0/count" in prop "items" of a widget: expected an integer, got the string "{{ $form.count }}".',
      ),
    ],
  },
  {
    name: 'a required prop that is missing',
    pageBody: { body: [{ kind: 'display', type: 'heading', props: {} }] },
    issues: [
      issue(
        'MISSING_KEY',
        '/body/0/props/text',
        'Missing required key "text" on the props of a widget.',
      ),
    ],
  },
  {
    name: 'a required prop on a widget with no `props` key: the same issue',
    pageBody: { body: [{ kind: 'display', type: 'heading' }] },
    issues: [
      issue(
        'MISSING_KEY',
        '/body/0/props/text',
        'Missing required key "text" on the props of a widget.',
      ),
    ],
  },
  {
    name: 'a required prop only with a state suffix',
    pageBody: {
      states: { compact: 'true' },
      body: [{ kind: 'display', type: 'heading', props: { 'text.compact': 'Hello' } }],
    },
    issues: [
      issue(
        'MISSING_KEY',
        '/body/0/props/text',
        'Missing required key "text" on the props of a widget.',
      ),
    ],
  },
  {
    name: 'a prop without the prop that it needs',
    pageBody: {
      body: [
        { kind: 'layout', type: 'card', uid: 'summary', children: [], props: { subtitle: 'Year' } },
      ],
    },
    issues: [
      issue(
        'MISSING_KEY',
        '/body/0/props/title',
        'Missing required key "title" on the props of widget "summary". The prop "subtitle" needs it.',
      ),
    ],
  },
  {
    name: 'a text for a prop that takes one constant or a number: the message names both',
    options: { catalog: TOOLBAR_CATALOG },
    pageBody: { body: [toolbar({ columns: '3' })] },
    issues: [
      issue(
        'INVALID_VALUE',
        '/body/0/props/columns',
        'Invalid prop "columns" of widget "tools": expected "auto" or an integer of 1 or more, got the string "3".',
      ),
    ],
  },
  {
    name: 'an object that fits none of two object shapes: the message says why for each shape',
    options: { catalog: TOOLBAR_CATALOG },
    pageBody: {
      body: [toolbar({ items: [{ separator: true }, { lable: 'Edit', value: 'edit' }] })],
    },
    issues: [
      issue(
        'INVALID_VALUE',
        '/body/0/props/items/1',
        'Invalid value at "/1" in prop "items" of widget "tools": expected an object, got an object that fits none of the 2 object shapes. Shape 1: unknown key "lable", missing key "label". Shape 2: unknown key "lable", unknown key "value", missing key "separator".',
      ),
    ],
  },
];

const wrongNames: WrongPageBody[] = [
  {
    name: 'two widgets with one uid',
    pageBody: { body: [custom({ uid: 'total' }), custom({ uid: 'total' })] },
    issues: [
      issue(
        'DUPLICATE_NAME',
        '/body/1/uid',
        `Duplicate name "total": the widget at "/body/0" has the same uid. ${UNIQUE_NAME} Change one of the two uids.`,
      ),
    ],
  },
  {
    name: 'two inputs with no uid on one path',
    pageBody: { body: [textinput('amount'), textinput('amount', { uid: '' })] },
    issues: [
      issue(
        'DUPLICATE_NAME',
        '/body/1/path',
        `Duplicate name "amount": the input at "/body/0" has the same path, and both inputs have no uid. The path is the name of an input with no uid. ${UNIQUE_NAME} Write a "uid" on one of them.`,
      ),
    ],
  },
  {
    name: 'an input with no uid whose path is the uid of a widget before it',
    pageBody: { body: [custom({ uid: 'amount' }), textinput('amount')] },
    issues: [
      issue(
        'DUPLICATE_NAME',
        '/body/1/path',
        `Duplicate name "amount": this input has no uid, so its path is its name, and the widget at "/body/0" has the same text as uid. ${UNIQUE_NAME} Write a "uid" on this input, or change that uid.`,
      ),
    ],
  },
  {
    name: 'a uid that is the path of an input with no uid before it',
    pageBody: { body: [textinput('amount'), custom({ uid: 'amount' })] },
    issues: [
      issue(
        'DUPLICATE_NAME',
        '/body/1/uid',
        `Duplicate name "amount": the input at "/body/0" has no uid, so its path is its name, and that path is the same text. ${UNIQUE_NAME} Change this uid, or write a "uid" on that input.`,
      ),
    ],
  },
  {
    name: 'three widgets with one uid: each later one names the first one',
    pageBody: { body: [custom({ uid: 'a' }), custom({ uid: 'a' }), custom({ uid: 'a' })] },
    issues: [
      issue(
        'DUPLICATE_NAME',
        '/body/1/uid',
        `Duplicate name "a": the widget at "/body/0" has the same uid. ${UNIQUE_NAME} Change one of the two uids.`,
      ),
      issue(
        'DUPLICATE_NAME',
        '/body/2/uid',
        `Duplicate name "a": the widget at "/body/0" has the same uid. ${UNIQUE_NAME} Change one of the two uids.`,
      ),
    ],
  },
  {
    name: 'one uid inside a layout and inside a row template',
    pageBody: {
      body: [grid([custom({ uid: 'note' })]), repeater('lines', [custom({ uid: 'note' })])],
    },
    issues: [
      issue(
        'DUPLICATE_NAME',
        '/body/1/props/template/children/0/uid',
        `Duplicate name "note": the widget at "/body/0/children/0" has the same uid. ${UNIQUE_NAME} Change one of the two uids.`,
      ),
    ],
  },
];

const wrongStates: WrongPageBody[] = [
  {
    name: 'a key of a widget with a state that the page body does not declare',
    pageBody: {
      states: { business: 'true', private: 'true' },
      body: [textinput('name', { 'label.busines': 'Company' })],
    },
    issues: [
      issue(
        'UNKNOWN_STATE',
        '/body/0/label.busines',
        `Unknown state "busines" in the key "label.busines" on widget "name".${TWO_STATES} Did you mean "business"?`,
      ),
    ],
  },
  {
    name: 'a key of `props` and a key of `on` with a state that is not declared',
    pageBody: {
      states: { business: 'true', private: 'true' },
      body: [
        textinput('name', {
          props: { 'placeholder.busines': 'Company' },
          on: { 'change.other': 'nameChanged' },
        }),
      ],
    },
    issues: [
      issue(
        'UNKNOWN_STATE',
        '/body/0/props/placeholder.busines',
        `Unknown state "busines" in the key "placeholder.busines" on the props of widget "name".${TWO_STATES} Did you mean "business"?`,
      ),
      issue(
        'UNKNOWN_STATE',
        '/body/0/on/change.other',
        `Unknown state "other" in the key "change.other" on the events of widget "name".${TWO_STATES}`,
      ),
    ],
  },
  {
    name: 'a state of `include.in` and of `exclude.from` that is not declared',
    pageBody: {
      states: { business: 'true', private: 'true' },
      body: [
        textinput('name', { include: { in: ['business', 'busines'] } }),
        textinput('vat', { exclude: { from: ['other'] } }),
      ],
    },
    issues: [
      issue(
        'UNKNOWN_STATE',
        '/body/0/include/in/1',
        `Unknown state "busines" in "include.in" on widget "name".${TWO_STATES} Did you mean "business"?`,
      ),
      issue(
        'UNKNOWN_STATE',
        '/body/1/exclude/from/0',
        `Unknown state "other" in "exclude.from" on widget "vat".${TWO_STATES}`,
      ),
    ],
  },
  {
    name: 'a state suffix in a page body with no states',
    pageBody: { body: [custom({ 'size.compact': 6 })] },
    issues: [
      issue(
        'UNKNOWN_STATE',
        '/body/0/size.compact',
        'Unknown state "compact" in the key "size.compact" on a widget. The page body declares no state.',
      ),
    ],
  },
  {
    name: 'a wrong state name and a wrong widget: the issues of the states come first',
    pageBody: {
      states: { 'my state': 'true' },
      body: [custom({ uid: 'my uid' })],
    },
    issues: [
      issue(
        'INVALID_VALUE',
        '/states/my state',
        `Invalid name of a state: expected names of ${UID_CHARACTERS}, joined by ":", got the string "my state".`,
      ),
      issue(
        'INVALID_VALUE',
        '/body/0/uid',
        `Invalid value of "uid" on widget "my uid": expected ${UID_CHARACTERS}, got the string "my uid".`,
      ),
    ],
  },
];

const wrongEvents: WrongPageBody[] = [
  {
    name: 'an event that the type does not send',
    pageBody: { body: [button({ on: { clik: 'saveStarted' } })] },
    issues: [
      issue(
        'UNKNOWN_EVENT',
        '/body/0/on/clik',
        'Unknown event "clik" on widget "save". Events of the widget type "button": load, click. Did you mean "click"?',
      ),
    ],
  },
  {
    name: 'an unknown event with a state suffix: the hint keeps the suffix',
    pageBody: { states: { busy: 'true' }, body: [button({ on: { 'clik.busy': 'saveStarted' } })] },
    issues: [
      issue(
        'UNKNOWN_EVENT',
        '/body/0/on/clik.busy',
        'Unknown event "clik" on widget "save". Events of the widget type "button": load, click. Did you mean "click.busy"?',
      ),
    ],
  },
  {
    name: 'an event on a type that sends no event',
    pageBody: { body: [heading({ on: { click: 'headingClicked' } })] },
    issues: [
      issue(
        'UNKNOWN_EVENT',
        '/body/0/on/click',
        'Unknown event "click" on a widget. The widget type "heading" sends no event.',
      ),
    ],
  },
  {
    name: 'an unknown event: the validator does not check its host event',
    options: { hostEvents: HOST_EVENTS },
    pageBody: { body: [button({ on: { clik: 'noHostEvent' } })] },
    issues: [
      issue(
        'UNKNOWN_EVENT',
        '/body/0/on/clik',
        'Unknown event "clik" on widget "save". Events of the widget type "button": load, click. Did you mean "click"?',
      ),
    ],
  },
  {
    name: 'a host event that the host does not have',
    options: { hostEvents: HOST_EVENTS },
    pageBody: { body: [button({ on: { click: 'saveStartd' } })] },
    issues: [
      issue(
        'UNKNOWN_HOST_EVENT',
        '/body/0/on/click',
        'Unknown host event "saveStartd" in the event "click" of widget "save". Host events: saveStarted, countriesNeeded. Did you mean "saveStarted"?',
      ),
    ],
  },
  {
    name: 'a host event with the name of a member of every object',
    options: { hostEvents: HOST_EVENTS },
    pageBody: { body: [button({ on: { click: 'toString' } })] },
    issues: [
      issue(
        'UNKNOWN_HOST_EVENT',
        '/body/0/on/click',
        'Unknown host event "toString" in the event "click" of widget "save". Host events: saveStarted, countriesNeeded.',
      ),
    ],
  },
  {
    name: 'a host event, when the host has no events',
    options: { hostEvents: {} },
    pageBody: { body: [button({ on: { click: 'saveStarted' } })] },
    issues: [
      issue(
        'UNKNOWN_HOST_EVENT',
        '/body/0/on/click',
        'Unknown host event "saveStarted" in the event "click" of widget "save". The host has no events.',
      ),
    ],
  },
  {
    name: 'a reference to a handler, which a page body does not have',
    options: { hostEvents: { saveStarted: {} } },
    pageBody: { body: [button({ on: { click: 'handlers.save' } })] },
    issues: [
      issue(
        'UNKNOWN_HOST_EVENT',
        '/body/0/on/click',
        'Unknown host event "handlers.save" in the event "click" of widget "save". Host events: saveStarted.',
      ),
    ],
  },
  {
    name: 'a value of `on` with a template, when the host gave no list of its events',
    pageBody: { body: [button({ on: { click: 'save{{ $form.kind }}' } })] },
    issues: [
      issue(
        'INVALID_VALUE',
        '/body/0/on/click',
        'Invalid value of "click" on the events of widget "save": expected the name of a host event, got the string "save{{ $form.kind }}". A {{ }} template cannot stand here.',
      ),
    ],
  },
  {
    name: 'a value of `on` with a template, when the host gave a list of its events',
    options: { hostEvents: HOST_EVENTS },
    pageBody: {
      body: [button({ on: { 'click.busy': '{{ $form.kind }}' } })],
      states: { busy: 'true' },
    },
    issues: [
      issue(
        'INVALID_VALUE',
        '/body/0/on/click.busy',
        'Invalid value of "click.busy" on the events of widget "save": expected the name of a host event, got the string "{{ $form.kind }}". A {{ }} template cannot stand here.',
      ),
    ],
  },
  {
    name: 'a host event on a widget event that it does not list',
    options: { hostEvents: HOST_EVENTS },
    pageBody: { body: [button({ on: { click: 'countriesNeeded' } })] },
    issues: [
      issue(
        'HOST_EVENT_NOT_ALLOWED',
        '/body/0/on/click',
        'The host event "countriesNeeded" cannot handle the event "click" of widget "save". It handles only: load.',
      ),
    ],
  },
  {
    name: 'a host event that lists two widget events, on another event',
    options: { hostEvents: { formChanged: { events: ['load', 'change'] } } },
    pageBody: { body: [button({ on: { click: 'formChanged' } })] },
    issues: [
      issue(
        'HOST_EVENT_NOT_ALLOWED',
        '/body/0/on/click',
        'The host event "formChanged" cannot handle the event "click" of widget "save". It handles only: load, change.',
      ),
    ],
  },
  {
    name: 'a host event with an empty list',
    options: { hostEvents: { neverSent: { events: [] } } },
    pageBody: { body: [button({ on: { click: 'neverSent' } })] },
    issues: [
      issue(
        'HOST_EVENT_NOT_ALLOWED',
        '/body/0/on/click',
        'The host event "neverSent" cannot handle the event "click" of widget "save". It handles no widget event.',
      ),
    ],
  },
  {
    name: 'a host event with no list on `load`, with and without a state suffix',
    options: { hostEvents: HOST_EVENTS },
    pageBody: {
      states: { busy: 'true' },
      body: [button({ on: { load: 'saveStarted', 'load.busy': 'saveStarted' } })],
    },
    issues: [
      issue(
        'HOST_EVENT_NOT_ALLOWED',
        '/body/0/on/load',
        'The host event "saveStarted" cannot handle the event "load" of widget "save". Only a host event that lists "load" can handle it.',
      ),
      issue(
        'HOST_EVENT_NOT_ALLOWED',
        '/body/0/on/load.busy',
        'The host event "saveStarted" cannot handle the event "load" of widget "save". Only a host event that lists "load" can handle it.',
      ),
    ],
  },
  {
    name: '`load`, when the host gave no list of its events',
    pageBody: { body: [button({ on: { load: 'countriesNeeded', click: 'anyName' } })] },
    issues: [
      issue(
        'HOST_EVENT_NOT_ALLOWED',
        '/body/0/on/load',
        'The event "load" of widget "save" needs a host event that lists "load", and the host gave no list of its events.',
      ),
    ],
  },
];

const wrongPaths: WrongPageBody[] = [
  {
    name: 'two inputs with the empty path, which is no name',
    pageBody: { body: [textinput(''), textinput('')] },
    issues: [
      issue(
        'INVALID_VALUE',
        '/body/0/path',
        `Invalid value of "path" on a widget: expected ${DOT_PATH}, got the string "".`,
      ),
      issue(
        'INVALID_VALUE',
        '/body/1/path',
        `Invalid value of "path" on a widget: expected ${DOT_PATH}, got the string "".`,
      ),
    ],
  },
  {
    name: 'a path with an empty part',
    pageBody: {
      body: [textinput('address..city'), textinput('.name'), textinput('name.', { uid: 'last' })],
    },
    issues: [
      issue(
        'INVALID_VALUE',
        '/body/0/path',
        `Invalid value of "path" on widget "address..city": expected ${DOT_PATH}, got the string "address..city".`,
      ),
      issue(
        'INVALID_VALUE',
        '/body/1/path',
        `Invalid value of "path" on widget ".name": expected ${DOT_PATH}, got the string ".name".`,
      ),
      issue(
        'INVALID_VALUE',
        '/body/2/path',
        `Invalid value of "path" on widget "last": expected ${DOT_PATH}, got the string "name.".`,
      ),
    ],
  },
  {
    name: 'a path with a part that reaches the prototype of an object',
    pageBody: {
      body: [
        textinput('__proto__.admin', { uid: 'admin' }),
        textinput('user.constructor'),
        textinput('prototype'),
      ],
    },
    issues: [
      issue(
        'INVALID_VALUE',
        '/body/0/path',
        `Invalid value of "path" on widget "admin": expected ${NO_FORBIDDEN_PART}, got the string "__proto__.admin".`,
      ),
      issue(
        'INVALID_VALUE',
        '/body/1/path',
        `Invalid value of "path" on widget "user.constructor": expected ${NO_FORBIDDEN_PART}, got the string "user.constructor".`,
      ),
      issue(
        'INVALID_VALUE',
        '/body/2/path',
        `Invalid value of "path" on widget "prototype": expected ${NO_FORBIDDEN_PART}, got the string "prototype".`,
      ),
    ],
  },
  {
    name: 'a path with a template',
    pageBody: { body: [textinput('lines.{{ $index }}.amount')] },
    issues: [
      issue(
        'INVALID_VALUE',
        '/body/0/path',
        `Invalid value of "path" on widget "lines.{{ $index }}.amount": expected ${DOT_PATH}, got the string "lines.{{ $index }}.amount". A {{ }} template cannot stand here.`,
      ),
    ],
  },
  {
    name: 'an input with no uid whose path cannot be a name',
    pageBody: { body: [textinput('toString'), textinput('phones[0]'), textinput('#0.1')] },
    issues: [
      issue(
        'INVALID_VALUE',
        '/body/0/path',
        `Invalid value of "path" on widget "toString": expected a path that can be the name of the input, got the string "toString".${PATH_IS_NAME} and a name is not a member of every JavaScript object.${WRITE_UID}`,
      ),
      issue(
        'INVALID_VALUE',
        '/body/1/path',
        `Invalid value of "path" on widget "phones[0]": expected a path that can be the name of the input, got the string "phones[0]".${PATH_IS_NAME} and a name does not end with an index such as "[0]".${WRITE_UID}`,
      ),
      issue(
        'INVALID_VALUE',
        '/body/2/path',
        `Invalid value of "path" on widget "#0.1": expected a path that can be the name of the input, got the string "#0.1".${PATH_IS_NAME} and the form uses names such as "#0.1" for the widgets with no name.${WRITE_UID}`,
      ),
    ],
  },
  {
    name: 'an input in a row whose path is not below the path of the repeater',
    pageBody: {
      body: [
        repeater('lines', [
          textinput('product'),
          grid([textinput('lines.amount', { uid: 'amount' })]),
          textinput('linesXitems.note'),
        ]),
      ],
    },
    issues: [
      issue(
        'INVALID_VALUE',
        '/body/0/props/template/children/0/path',
        `Invalid value of "path" on widget "product": expected a path that starts with "lines.items.", got the string "product".${ROW_PATH} For example "lines.items.product".`,
      ),
      issue(
        'INVALID_VALUE',
        '/body/0/props/template/children/1/children/0/path',
        `Invalid value of "path" on widget "amount": expected a path that starts with "lines.items.", got the string "lines.amount".${ROW_PATH} For example "lines.items.amount".`,
      ),
      issue(
        'INVALID_VALUE',
        '/body/0/props/template/children/2/path',
        `Invalid value of "path" on widget "linesXitems.note": expected a path that starts with "lines.items.", got the string "linesXitems.note".${ROW_PATH} For example "lines.items.linesXitems.note".`,
      ),
    ],
  },
  {
    name: 'an input in a row whose path has the length of the path of the row',
    pageBody: { body: [repeater('tags', [textinput('tags.itemz')])] },
    issues: [
      issue(
        'INVALID_VALUE',
        '/body/0/props/template/children/0/path',
        `Invalid value of "path" on widget "tags.itemz": expected a path that starts with "tags.items.", got the string "tags.itemz".${ROW_PATH} For example "tags.items.itemz".`,
      ),
    ],
  },
  {
    name: 'an input with an empty uid whose path cannot be a name',
    pageBody: { body: [textinput('toString', { uid: '' })] },
    issues: [
      issue(
        'INVALID_VALUE',
        '/body/0/path',
        `Invalid value of "path" on widget "toString": expected a path that can be the name of the input, got the string "toString".${PATH_IS_NAME} and a name is not a member of every JavaScript object.${WRITE_UID}`,
      ),
    ],
  },
  {
    name: 'a repeater in a row, and an input in the row of a repeater in a row',
    pageBody: {
      body: [
        repeater('teams', [
          repeater('members', [textinput('teams.items.members.items.name')]),
          repeater('teams.items.players', [textinput('teams.items.name')]),
        ]),
      ],
    },
    issues: [
      issue(
        'INVALID_VALUE',
        '/body/0/props/template/children/0/path',
        `Invalid value of "path" on widget "members": expected a path that starts with "teams.items.", got the string "members".${ROW_PATH} For example "teams.items.members".`,
      ),
      issue(
        'INVALID_VALUE',
        '/body/0/props/template/children/1/props/template/children/0/path',
        `Invalid value of "path" on widget "teams.items.name": expected a path that starts with "teams.items.players.items.", got the string "teams.items.name".${ROW_PATH} For example "teams.items.players.items.name".`,
      ),
    ],
  },
  {
    name: 'an input in a row whose right path is too long for an example',
    pageBody: {
      body: [repeater('customers.billing.addresses', [textinput('streetName', { uid: 'street' })])],
    },
    issues: [
      issue(
        'INVALID_VALUE',
        '/body/0/props/template/children/0/path',
        `Invalid value of "path" on widget "street": expected a path that starts with "customers.billing.addresses.items.", got the string "streetName".${ROW_PATH}`,
      ),
    ],
  },
];

const wrongValidators: WrongPageBody[] = [
  {
    name: 'a validator type that the host does not have',
    pageBody: {
      states: { business: 'true' },
      body: [
        textinput('name', { validator: { type: 'strin', minLength: 2 } }),
        textinput('vat', { 'validator.business': { type: 'vat' } }),
      ],
    },
    options: { validators: VALIDATORS },
    issues: [
      issue(
        'UNKNOWN_VALIDATOR',
        '/body/0/validator/type',
        'Unknown validator type "strin" on widget "name". Validator types of the host: string, number, custom. Did you mean "string"?',
      ),
      issue(
        'UNKNOWN_VALIDATOR',
        '/body/1/validator.business/type',
        'Unknown validator type "vat" on widget "vat". Validator types of the host: string, number, custom.',
      ),
    ],
  },
  {
    name: 'a rule that the validator type does not have',
    pageBody: {
      body: [
        textinput('vat', { validator: { type: 'custom', vta: true, iban: false } }),
        textinput('age', { validator: { type: 'number', min: 18 } }),
      ],
    },
    options: { validators: VALIDATORS },
    issues: [
      issue(
        'UNKNOWN_VALIDATOR',
        '/body/0/validator/vta',
        'Unknown rule "vta" of the validator type "custom" on widget "vat". Rules of that type: vat, iban. Did you mean "vat"?',
      ),
      issue(
        'UNKNOWN_VALIDATOR',
        '/body/1/validator/min',
        'Unknown rule "min" of the validator type "number" on widget "age". That type has no rules.',
      ),
    ],
  },
  {
    name: 'a validator type with a template and other characters, which the form reads as a type',
    pageBody: {
      body: [
        textinput('name', { validator: { type: '{{ $form.kind }} ' } }),
        textinput('vat', { validator: { type: 'str{{ $form.kind }}', required: true } }),
      ],
    },
    options: { validators: VALIDATORS },
    issues: [
      issue(
        'UNKNOWN_VALIDATOR',
        '/body/0/validator/type',
        'Unknown validator type "{{ $form.kind }} " on widget "name". Validator types of the host: string, number, custom. A type is a template only when it is exactly one {{ }}.',
      ),
      issue(
        'UNKNOWN_VALIDATOR',
        '/body/1/validator/type',
        'Unknown validator type "str{{ $form.kind }}" on widget "vat". Validator types of the host: string, number, custom. A type is a template only when it is exactly one {{ }}.',
      ),
    ],
  },
  {
    name: 'a validator when the host has no validator types',
    pageBody: { body: [textinput('name', { validator: { type: 'string' } })] },
    options: { validators: {} },
    issues: [
      issue(
        'UNKNOWN_VALIDATOR',
        '/body/0/validator/type',
        'Unknown validator type "string" on widget "name". The host has no validator types.',
      ),
    ],
  },
];

const wrongPageBodies: WrongPageBody[] = [
  ...wrongTypes,
  ...wrongProps,
  ...wrongNames,
  ...wrongStates,
  ...wrongEvents,
  ...wrongPaths,
  ...wrongValidators,
];

describe('validatePageBody, for a page body that the rules allow', () => {
  it('gives a copy of the page body and no issue', () => {
    const pageBody = {
      states: { business: 'true', 'register:adult': 'true' },
      body: [
        textinput('name', {
          uid: 'full-name_1',
          'label.business': 'Company',
          include: { in: ['business'] },
          props: { placeholder: 'Your name', 'maxLength.business': 80 },
          on: { change: 'nameChanged', 'blur.register:adult': 'nameLeft' },
        }),
        textinput('vat', { exclude: { from: ['register:adult'] } }),
        grid([heading(), button({ props: { variant: 'primary' }, on: { click: 'saveStarted' } })]),
        repeater('lines', [textinput('lines.items.amount')]),
      ],
    };

    const result = validate(pageBody);

    expect(result).toStrictEqual({ ok: true, value: pageBody, issues: [] });
    expect(result.ok && result.value !== pageBody).toBe(true);
  });

  it('accepts a page body with no widget and no states', () => {
    expect(validate({ body: [] })).toStrictEqual({ ok: true, value: { body: [] }, issues: [] });
  });

  it('accepts every prop for an entry with no `props`', () => {
    const pageBody = { body: [custom({ props: { anything: [1, { deep: null }] } })] };

    expect(validate(pageBody).issues).toEqual([]);
  });

  it('accepts a text that is exactly one template for a prop of every shape', () => {
    const pageBody = {
      body: [
        textinput('name', { props: { maxLength: '{{ $form.max }}' } }),
        button({ props: { variant: '{{ $form.variant }}' } }),
        { kind: 'display', type: 'menu', props: { items: '{{ $sources.items }}' } },
      ],
    };

    expect(validate(pageBody).issues).toEqual([]);
  });

  it('does not check the row template of a repeater against the shape of the prop', () => {
    const catalog: AppCatalog = {
      repeater: {
        kind: 'input',
        events: [],
        props: { template: { type: 'string' } },
        required: ['template'],
      },
      grid: { kind: 'layout', events: [], props: {} },
    };

    expect(validatePageBody({ body: [repeater('lines', [])] }, { catalog }).issues).toEqual([]);
  });

  it('suggests the prop `template` with a state suffix only for a type that is no repeater', () => {
    const catalog: AppCatalog = {
      panel: { kind: 'display', events: [], props: { template: { type: 'object' } } },
    };
    const pageBody = {
      states: { compact: 'true' },
      body: [{ kind: 'display', type: 'panel', props: { 'templte.compact': {} } }],
    };

    expect(validatePageBody(pageBody, { catalog }).issues).toEqual([
      issue(
        'UNKNOWN_KEY',
        '/body/0/props/templte.compact',
        'Unknown key "templte.compact" on the props of a widget. Allowed keys: template. Did you mean "template.compact"?',
      ),
    ]);
  });

  it('reads the prop `template` as a widget only for the type `repeater`', () => {
    const catalog: AppCatalog = {
      ...CATALOG,
      panel: { kind: 'display', events: [], props: { template: { type: 'object' } } },
    };
    const pageBody = {
      body: [
        { kind: 'display', type: 'panel', props: { template: { kind: 'display', type: 'gauge' } } },
      ],
    };

    expect(validatePageBody(pageBody, { catalog }).issues).toEqual([]);
  });

  it('accepts a prop and the prop that it needs', () => {
    const pageBody = {
      body: [
        {
          kind: 'layout',
          type: 'card',
          children: [],
          props: { subtitle: 'Year', title: 'Sales' },
        },
      ],
    };

    expect(validate(pageBody).issues).toEqual([]);
  });

  it('accepts a prop with a state suffix when only that prop needs another prop', () => {
    const pageBody = {
      states: { compact: 'true' },
      body: [{ kind: 'layout', type: 'card', children: [], props: { 'subtitle.compact': 'Year' } }],
    };

    expect(validate(pageBody).issues).toEqual([]);
  });

  it('accepts two inputs on one path when one of them has a uid', () => {
    const pageBody = { body: [textinput('amount'), textinput('amount', { uid: 'amountAgain' })] };

    expect(validate(pageBody).issues).toEqual([]);
  });

  it('accepts a path that is a name only for an input with a uid', () => {
    const pageBody = {
      body: [
        textinput('toString', { uid: 'text' }),
        textinput('phones[0]', { uid: 'firstPhone' }),
        textinput('#0', { uid: 'number' }),
      ],
    };

    expect(validate(pageBody).issues).toEqual([]);
  });

  it.each(['city[12', 'city[]', 'city12]', 'city[/]', 'city[:]', 'city[1a]'])(
    'accepts the path %s for an input with no uid, because it does not end with an index',
    (path) => {
      expect(validate({ body: [textinput(path)] }).issues).toEqual([]);
    },
  );

  it.each(['city[9]', 'city[0]', '[12]', 'rows[3][10]'])(
    'refuses the path %s for an input with no uid, because it ends with an index',
    (path) => {
      const found = validate({ body: [textinput(path)] }).issues;

      expect(found.map((one) => `${one.code} ${one.path}`)).toEqual(['INVALID_VALUE /body/0/path']);
      expect(found[0].message).toContain('a name does not end with an index such as "[0]"');
    },
  );

  it.each(['#0', '#0.0', '#0.1.t'])(
    'refuses the path %s for an input with no uid, because the form can give that name',
    (path) => {
      const found = validate({ body: [textinput(path)] }).issues;

      expect(found.map((one) => `${one.code} ${one.path}`)).toEqual(['INVALID_VALUE /body/0/path']);
      expect(found[0].message).toContain('the form uses names such as "#0.1"');
    },
  );

  it.each(['#', '#1', '#00', '#0a', 'a.#0'])(
    'accepts the path %s for an input with no uid, because the form never gives that name',
    (path) => {
      expect(validate({ body: [textinput(path)] }).issues).toEqual([]);
    },
  );

  it('accepts the path of a row and each path below it for an input in that row', () => {
    const pageBody = {
      body: [
        repeater('tags', [textinput('tags.items')]),
        repeater('teams', [
          textinput('teams.items.name'),
          repeater('teams.items.members', [textinput('teams.items.members.items.email')]),
        ]),
      ],
    };

    expect(validate(pageBody).issues).toEqual([]);
  });

  it('does not compare a path with the path of a repeater that has a fault', () => {
    const pageBody = { body: [repeater('lines..all', [textinput('product')])] };

    expect(validate(pageBody).issues.map((found) => found.path)).toEqual(['/body/0/path']);
  });

  it('checks no validator when the host gave no list of its validator types', () => {
    const pageBody = { body: [textinput('name', { validator: { type: 'strin', minLenght: 2 } })] };

    expect(validate(pageBody).issues).toEqual([]);
  });

  it('accepts each rule for a validator type with no list of rules', () => {
    const pageBody = { body: [textinput('name', { validator: { type: 'string', minLenght: 2 } })] };

    expect(validate(pageBody, { validators: VALIDATORS }).issues).toEqual([]);
  });

  it('does not check a validator that is one template, or one with a template as type', () => {
    const pageBody = {
      states: { business: 'true' },
      body: [
        textinput('name', { validator: '{{ $fn.nameRules() }}' }),
        textinput('vat', { 'validator.business': { type: '{{ $form.kind }}', vta: true } }),
      ],
    };

    expect(validate(pageBody, { validators: VALIDATORS }).issues).toEqual([]);
  });

  it('reads no other object of an input as a validator', () => {
    const house = { type: 'house', rooms: 3 };
    const pageBody = { body: [textinput('home', { defaultValue: house })] };

    expect(validate(pageBody, { validators: VALIDATORS }).issues).toEqual([]);
  });

  it('accepts a state whose parent state is not declared', () => {
    const pageBody = {
      states: { 'register:adult': 'true' },
      body: [textinput('name', { 'label.register:adult': 'Name of the adult' })],
    };

    expect(validate(pageBody).issues).toEqual([]);
  });

  it('accepts `load` for a host event that lists it, and every other event for one with no list', () => {
    const pageBody = {
      body: [
        textinput('country', { on: { load: 'countriesNeeded', change: 'saveStarted' } }),
        button({ on: { click: 'saveStarted' } }),
      ],
    };

    expect(validate(pageBody, { hostEvents: HOST_EVENTS }).issues).toEqual([]);
  });

  it('checks no name of a host event when the host gave no list', () => {
    const pageBody = { body: [button({ on: { click: 'anyName' } })] };

    expect(validate(pageBody).issues).toEqual([]);
  });

  it('accepts the allowed types, and a type two times in the list', () => {
    const options = { allowedWidgets: ['heading', 'heading'] };

    expect(validate({ body: [heading()] }, options).issues).toEqual([]);
  });

  it('accepts a listed widget event with a state suffix', () => {
    const pageBody = {
      states: { busy: 'true' },
      body: [button({ on: { 'load.busy': 'countriesNeeded' } })],
    };

    expect(validate(pageBody, { hostEvents: HOST_EVENTS }).issues).toEqual([]);
  });

  it('accepts an event of a widget of the host in the list of a host event', () => {
    const catalog: AppCatalog = {
      ...CATALOG,
      'acme-mapPicker': { kind: 'input', events: ['placePicked'] },
    };
    const pageBody = {
      body: [
        { kind: 'input', type: 'acme-mapPicker', path: 'home', on: { placePicked: 'homeSet' } },
      ],
    };
    const options = { catalog, hostEvents: { homeSet: { events: ['placePicked'] } } };

    expect(validatePageBody(pageBody, options).issues).toEqual([]);
  });

  it('accepts a host event that lists an event of a type outside `allowedWidgets`', () => {
    // A heading sends no event, and `load` is an event of other types of the catalog.
    const options = { allowedWidgets: ['heading'], hostEvents: HOST_EVENTS };

    expect(validate({ body: [heading()] }, options).issues).toEqual([]);
  });

  it('accepts options that are an object of a class', () => {
    class PageRules {
      catalog = CATALOG;
      allowedWidgets = ['heading'];
    }

    expect(validatePageBody({ body: [heading()] }, new PageRules()).issues).toEqual([]);
  });
});

describe('validatePageBody, for a page body that a rule does not allow', () => {
  it.each(wrongPageBodies)('gives every issue of $name', ({ pageBody, options, issues }) => {
    expect(validate(pageBody, options)).toStrictEqual({ ok: false, issues });
  });

  it('has a case for each code that only the validator gives', () => {
    const codesOfCases = new Set(
      wrongPageBodies.flatMap((wrong) => wrong.issues.map((found) => found.code)),
    );

    expect(validatorIssueCodes.filter((code) => !codesOfCases.has(code))).toEqual([]);
  });

  it.each([
    { path: 'product.name', example: 'lines.items.product.name' },
    { path: 'lines.product.name', example: 'lines.items.product.name' },
    { path: 'lines.0.product.name', example: 'lines.items.product.name' },
    { path: 'line.items.product.name', example: 'lines.items.product.name' },
    { path: 'line.items.2.product.name', example: 'lines.items.product.name' },
    { path: 'line', example: 'lines.items.line' },
    { path: 'lines.line', example: 'lines.items.line' },
    { path: 'product.lines', example: 'lines.items.product.lines' },
  ])('gives the example $example for the path $path in a row', ({ path, example }) => {
    const { issues } = validate({ body: [repeater('lines', [textinput(path, { uid: 'input' })])] });

    expect(issues).toHaveLength(1);
    expect(issues[0].message.endsWith(` For example "${example}".`)).toBe(true);
  });

  it('gives the example of the nearest row for an input in a row of a row', () => {
    const inputOf = (path: string) => repeater('a.items.b', [textinput(path, { uid: 'input' })]);

    const messages = ['a.items.b.name', 'b.items.name', 'a.item.b.items.name'].map((path) => {
      const { issues } = validate({ body: [repeater('a', [inputOf(path)])] });
      return issues.map((found) => found.message.slice(found.message.indexOf(' For example')));
    });

    const example = ' For example "a.items.b.items.name".';
    expect(messages).toEqual([[example], [example], [example]]);
  });

  it.each([
    'lines',
    '0',
    'items',
    'a'.repeat(41),
    `product.${'a'.repeat(21)}`,
    // The first key can be the path of the repeater with a typing mistake, or another list.
    'line.amount',
    'line.0.amount',
    'item.amount',
    'rows.0.amount',
    'items.rows.0.amount',
  ])('gives no example for the path %s in a row', (path) => {
    const body = [repeater('lines', [textinput(path, { uid: 'input' })])];

    const { issues } = validate({ body });

    expect(issues).toHaveLength(1);
    expect(issues[0].message.endsWith(ROW_PATH)).toBe(true);
  });

  it.each(['1st', 'my uid', 'a.b', '#root', 'box[2]', '_name', '-name', 'caf\u00e9'])(
    'refuses the uid %j for its characters',
    (uid) => {
      const message = `Invalid value of "uid" on widget "${uid}": expected ${UID_CHARACTERS}, got the string "${uid}".`;

      expect(validate({ body: [custom({ uid })] }).issues).toEqual([
        issue('INVALID_VALUE', '/body/0/uid', message),
      ]);
    },
  );

  it.each([
    'constructor',
    'hasOwnProperty',
    'isPrototypeOf',
    'propertyIsEnumerable',
    'toLocaleString',
    'toString',
    'valueOf',
    '__proto__',
    '__defineGetter__',
    '__defineSetter__',
    '__lookupGetter__',
    '__lookupSetter__',
  ])('refuses the uid %j, the name of a member of every object', (uid) => {
    const message = `Invalid value of "uid" on widget "${uid}": expected a name that is not a member of every JavaScript object, got the string "${uid}".`;

    expect(validate({ body: [custom({ uid })] }).issues).toEqual([
      issue('INVALID_VALUE', '/body/0/uid', message),
    ]);
  });

  it.each(['constructor', 'toString'])(
    'refuses the prop %j, the name of a member of every object, for a type with no such prop',
    (prop) => {
      const pageBody = { body: [{ ...heading(), props: { [prop]: 'x' } }] };
      const catalog: AppCatalog = {
        heading: { kind: 'display', events: [], props: { text: { type: 'string' } } },
      };

      expect(validatePageBody(pageBody, { catalog }).issues).toEqual([
        issue(
          'UNKNOWN_KEY',
          `/body/0/props/${prop}`,
          `Unknown key "${prop}" on the props of a widget. Allowed keys: text.`,
        ),
      ]);
    },
  );

  it('refuses each name that every object has as a member', () => {
    const memberNames = Object.getOwnPropertyNames(Object.prototype);
    const refusedNames = memberNames.filter((uid) => {
      const { issues } = validate({ body: [custom({ uid })] });
      return issues.length === 1 && issues[0].path === '/body/0/uid';
    });

    expect(refusedNames).toEqual(memberNames);
  });

  it.each(['', 'a.b', 'my state', 'a::b', ':a', 'a:', '1a', 'a:1b'])(
    'refuses the state name %j for its characters',
    (name) => {
      const message = `Invalid name of a state: expected names of ${UID_CHARACTERS}, joined by ":", got the string "${name}".`;

      expect(validate({ states: { [name]: 'true' }, body: [] }).issues).toEqual([
        issue('INVALID_VALUE', `/states/${name}`, message),
      ]);
    },
  );

  it.each(['toString', 'register:constructor', 'valueOf:adult'])(
    'refuses the state name %j, which has the name of a member of every object',
    (name) => {
      const message = `Invalid name of a state: expected no name that is a member of every JavaScript object, got the string "${name}".`;

      expect(validate({ states: { [name]: 'true' }, body: [] }).issues).toEqual([
        issue('INVALID_VALUE', `/states/${name}`, message),
      ]);
    },
  );

  it('lists at most 100 declared states in a message', () => {
    const stateNames = Array.from({ length: 101 }, (_unused, index) => `state${index}`);
    const states = Object.fromEntries(stateNames.map((name) => [name, 'true']));
    const listedNames = stateNames.slice(0, 100).map((name) => `"${name}"`);

    const { issues } = validate({ states, body: [custom({ 'size.other': 6 })] });

    expect(issues).toEqual([
      issue(
        'UNKNOWN_STATE',
        '/body/0/size.other',
        `Unknown state "other" in the key "size.other" on a widget. Declared states: ${listedNames.join(', ')}, and 1 more.`,
      ),
    ]);
  });

  it.each([
    { count: 500, hint: ' Did you mean "state499"?' },
    { count: 501, hint: ' more.' },
  ])('compares an unknown state with at most 500 declared states: $count', ({ count, hint }) => {
    const stateNames = Array.from({ length: count }, (_unused, index) => `state${index}`);
    const states = Object.fromEntries(stateNames.map((name) => [name, 'true']));

    const { issues } = validate({ states, body: [custom({ 'size.xstate499': 6 })] });

    expect(issues).toHaveLength(1);
    expect(issues[0].message.endsWith(hint)).toBe(true);
  });

  it('gives all of a state suffix of at most 40 characters in the hint for a key', () => {
    const messageOf = (state: string) => {
      const { issues } = validate({
        states: { [state]: 'true' },
        body: [button({ on: { [`clik.${state}`]: 'saveStarted' } })],
      });
      expect(issues).toHaveLength(1);
      return issues[0].message;
    };
    const longest = 'a'.repeat(40);

    expect(messageOf(longest).endsWith(` Did you mean "click.${longest}"?`)).toBe(true);
    expect(messageOf(`${longest}a`)).not.toContain('Did you mean');
  });

  it('suggests no state whose name another issue refuses', () => {
    const states = { 'my state': 'true', toString: 'true' };
    const body = [custom({ 'size.my_state': 6, 'size.toStrin': 6 })];

    const messages = validate({ states, body }).issues.map((found) => found.message);

    expect(messages).toHaveLength(4);
    expect(messages.filter((message) => message.includes('Did you mean'))).toEqual([]);
  });

  it('ends a list of more than 100 issues with the number of all issues', () => {
    const body = Array.from({ length: 150 }, () => ({ kind: 'display', type: 'gauge' }));

    const result = validate({ body });

    expect(result.ok).toBe(false);
    expect(result.issues).toHaveLength(101);
    expect(result.issues[100]).toEqual({
      code: 'TOO_MANY_ISSUES',
      severity: 'error',
      message:
        'The validator found 150 issues, and this list has 100 of them. A list ends at 100 issues or at 1000000 characters of paths and messages.',
      path: '',
    });
  });
});

describe('validatePageBody, for a large page body', () => {
  /** Runs the function on one widget, and checks that it needs less than one second. */
  function validateInTime(shape: AppPropShape, value: unknown) {
    const catalog: AppCatalog = {
      list: { kind: 'display', events: [], props: { items: shape } },
    };
    const start = performance.now();
    const result = validatePageBody(
      { body: [{ kind: 'display', type: 'list', props: { items: value } }] },
      { catalog },
    );
    expect(performance.now() - start).toBeLessThan(1000);
    return result;
  }

  const longEnum: AppPropShape = {
    enum: Array.from({ length: 500 }, (_unused, index) => `name${index}`),
  };

  it('builds no text of a message for a value that fits', () => {
    const items = Array.from({ length: 100_000 }, () => 'name1');

    expect(validateInTime({ type: 'array', items: longEnum }, items).ok).toBe(true);
  });

  it('builds no text of a message after the list of issues is full', () => {
    const items = Array.from({ length: 100_000 }, () => 'nam1');

    const { issues } = validateInTime({ type: 'array', items: longEnum }, items);

    expect(issues).toHaveLength(101);
    expect(issues[99].message).toContain('Did you mean "name1"?');
    expect(issues[100].message).toContain('found 100000 issues');
  });

  it('does not copy a long key for each wrong value below it', () => {
    const shape: AppPropShape = {
      additionalProperties: { type: 'array', items: { type: 'string' } },
    };
    const value = { ['a'.repeat(1_000_000)]: Array.from({ length: 50_000 }, () => 5) };

    const { issues } = validateInTime(shape, value);

    // The path of the first issue fills the list.
    expect(issues).toHaveLength(2);
    expect(issues[1].message).toContain('found 50000 issues');
  });

  it('gives no hint for the name of a state that a message quotes only in part', () => {
    const declared = 'a'.repeat(20_000);
    const start = performance.now();

    const { issues } = validate({
      states: { [declared]: 'true' },
      body: [custom({ [`size.${declared}b`]: 6 })],
    });

    expect(performance.now() - start).toBeLessThan(1000);
    const quoted = `"${'a'.repeat(40)}..."`;
    expect(issues).toEqual([
      issue(
        'UNKNOWN_STATE',
        `/body/0/size.${declared}b`,
        `Unknown state ${quoted} in the key "size.${'a'.repeat(35)}..." on a widget. Declared states: ${quoted}.`,
      ),
    ]);
  });
});

describe('validatePageBody, for a page body with a wrong form', () => {
  it('gives the issue of the form for a value that is no object', () => {
    expect(validate(3)).toStrictEqual({
      ok: false,
      issues: [issue('INVALID_TYPE', '', 'Expected a page body object, got the number 3.')],
    });
  });

  it('runs no rule of the catalog on a page body with a wrong form', () => {
    // The input has no path, and its type is no type of the catalog.
    const result = validate({ body: [{ kind: 'input', type: 'gauge' }] });

    expect(result.issues.map(({ code, path }) => ({ code, path }))).toEqual([
      { code: 'MISSING_KEY', path: '/body/0/path' },
    ]);
  });

  it('suggests `body` for the key `form`', () => {
    const { issues } = validate({ form: [] });

    expect(issues.map(({ code, path }) => ({ code, path }))).toEqual([
      { code: 'UNKNOWN_KEY', path: '/form' },
      { code: 'MISSING_KEY', path: '/body' },
    ]);
    expect(issues[0].message).toContain('Did you mean "body"?');
  });
});

describe('validatePageBody, for an option with a fault', () => {
  it('throws a TypeError that lists the faults of the catalog', () => {
    const catalog = {
      map: { kind: 'input', events: [], props: { zoom: { type: 'intger' } } },
      note: { kind: 'text', events: [] },
    } as unknown as AppCatalog;

    let thrown: unknown;
    try {
      validatePageBody({ body: [] }, { catalog });
    } catch (error) {
      thrown = error;
    }

    expect(thrown).toBeInstanceOf(TypeError);
    const lines = (thrown as TypeError).message.split('\n');
    expect(lines).toHaveLength(3);
    expect(lines[0]).toBe('Invalid option "catalog" of validatePageBody.');
    expect(lines[1]).toMatch(/^- at "\/map\/props\/zoom\/type": Invalid .*"intger"/);
    expect(lines[2]).toMatch(/^- at "\/note\/kind": Invalid .*"text"/);
  });

  it('throws at each call with a catalog that has a fault', () => {
    const catalog = { note: { kind: 'text', events: [] } } as unknown as AppCatalog;

    expect(() => validatePageBody({ body: [] }, { catalog })).toThrow(TypeError);
    expect(() => validatePageBody({ body: [] }, { catalog })).toThrow(TypeError);
  });

  it.each([undefined, null, 'catalog', 3])('throws for the catalog %j', (catalog) => {
    const options = { catalog } as unknown as ValidatePageBodyOptions;

    expect(() => validatePageBody({ body: [] }, options)).toThrow(
      /^Invalid option "catalog" of validatePageBody\.\n- at "": /,
    );
  });

  it('checks a catalog object one time, and reads its own copy after that', () => {
    const catalog = { note: { kind: 'display', events: [] } };
    const pageBody = { body: [{ kind: 'display', type: 'note' }] };
    const options = { catalog } as unknown as ValidatePageBodyOptions;
    expect(validatePageBody(pageBody, options).ok).toBe(true);

    catalog.note.kind = 'no kind';

    expect(validatePageBody(pageBody, options).ok).toBe(true);
  });

  it.each([
    ['a value that is no list', 'heading', '- at "": Invalid option "allowedWidgets": '],
    [
      'an item that is no text',
      ['heading', 3],
      '- at "/1": Invalid allowed widget type at index 1: ',
    ],
    [
      'a type that the catalog does not have',
      ['heading', 'buton'],
      '- at "/1": Invalid allowed widget type at index 1: expected a widget type of the catalog, got the string "buton". Did you mean "button"?',
    ],
    [
      'the name of a member of every object',
      ['toString'],
      '- at "/0": Invalid allowed widget type at index 0: expected a widget type of the catalog, got the string "toString".',
    ],
  ])('throws for `allowedWidgets` with %s', (_name, allowedWidgets, fault) => {
    const options = { allowedWidgets } as unknown as Options;

    let thrown: unknown;
    try {
      validate({ body: [] }, options);
    } catch (error) {
      thrown = error;
    }

    expect(thrown).toBeInstanceOf(TypeError);
    const lines = (thrown as TypeError).message.split('\n');
    expect(lines[0]).toBe('Invalid option "allowedWidgets" of validatePageBody.');
    expect(lines[1].startsWith(fault)).toBe(true);
    expect(lines).toHaveLength(2);
  });

  it.each([
    ['a value that is no object', ['saveStarted'], '- at "": Invalid option "hostEvents": '],
    ['a host event that is no object', { saveStarted: true }, '- at "/saveStarted": '],
    [
      'a host event with an unknown key',
      { saveStarted: { event: ['click'] } },
      '- at "/saveStarted/event": Unknown key "event" on a host event. Allowed keys: events. Did you mean "events"?',
    ],
    [
      'a list of events that is no list',
      { saveStarted: { events: 'click' } },
      '- at "/saveStarted/events": ',
    ],
    [
      'a widget event that is no text',
      { saveStarted: { events: ['click', 3] } },
      '- at "/saveStarted/events/1": ',
    ],
  ])('throws for `hostEvents` with %s', (_name, hostEvents, fault) => {
    const options = { hostEvents } as unknown as Options;

    let thrown: unknown;
    try {
      validate({ body: [] }, options);
    } catch (error) {
      thrown = error;
    }

    expect(thrown).toBeInstanceOf(TypeError);
    const lines = (thrown as TypeError).message.split('\n');
    expect(lines[0]).toBe('Invalid option "hostEvents" of validatePageBody.');
    expect(lines[1].startsWith(fault)).toBe(true);
    expect(lines).toHaveLength(2);
  });

  it.each([
    [
      'a host event that is no object',
      { saveStarted: true },
      '- at "/saveStarted": Invalid host event "saveStarted": expected an object, got the boolean true.',
    ],
    [
      'a widget event that is no text',
      { saveStarted: { events: ['click', 3] } },
      '- at "/saveStarted/events/1": Invalid widget event at index 1: expected a string, got the number 3.',
    ],
  ])('gives the whole message for `hostEvents` with %s', (_name, hostEvents, fault) => {
    const options = { hostEvents } as unknown as Options;

    let thrown: unknown;
    try {
      validate({ body: [] }, options);
    } catch (error) {
      thrown = error;
    }

    expect(thrown).toBeInstanceOf(TypeError);
    expect((thrown as TypeError).message).toBe(
      `Invalid option "hostEvents" of validatePageBody.\n${fault}`,
    );
  });

  it('ends the message of an option with more than 100 faults with the number of all faults', () => {
    const allowedWidgets = Array.from({ length: 150 }, () => 3);
    const faults = Array.from({ length: 100 }, (_unused, index) => {
      return `- at "/${index}": Invalid allowed widget type at index ${index}: expected a string, got the number 3.`;
    });
    const options = { allowedWidgets } as unknown as Options;

    let thrown: unknown;
    try {
      validate({ body: [] }, options);
    } catch (error) {
      thrown = error;
    }

    expect(thrown).toBeInstanceOf(TypeError);
    expect((thrown as TypeError).message).toBe(
      [
        'Invalid option "allowedWidgets" of validatePageBody.',
        ...faults,
        '- at "": The check of the options found 150 issues, and this list has 100 of them. A list ends at 100 issues or at 1000000 characters of paths and messages.',
      ].join('\n'),
    );
  });

  it('checks the options before the page body', () => {
    const options = { allowedWidgets: ['buton'] };

    expect(() => validate('no page body', options)).toThrow(TypeError);
  });

  it.each([
    [
      'a key that is near the name of an option',
      { allowedWidget: ['button'] },
      '- at "/allowedWidget": Unknown key "allowedWidget" on the options. Allowed keys: catalog, allowedWidgets, hostEvents, validators. Did you mean "allowedWidgets"?',
    ],
    [
      'a key that is near no name of an option',
      { strict: true },
      '- at "/strict": Unknown key "strict" on the options. Allowed keys: catalog, allowedWidgets, hostEvents, validators.',
    ],
    [
      'an unknown key that has no value',
      { hostEvent: undefined },
      '- at "/hostEvent": Unknown key "hostEvent" on the options. Allowed keys: catalog, allowedWidgets, hostEvents, validators. Did you mean "hostEvents"?',
    ],
  ])('throws for the options with %s', (_name, otherKeys, fault) => {
    const options = otherKeys as unknown as Options;

    let thrown: unknown;
    try {
      validate({ body: [] }, options);
    } catch (error) {
      thrown = error;
    }

    expect(thrown).toBeInstanceOf(TypeError);
    expect((thrown as TypeError).message).toBe(`Invalid options of validatePageBody.\n${fault}`);
  });

  it('lists each unknown key of the options', () => {
    const options = { allowedWidget: ['button'], hostEvent: {} } as unknown as Options;

    let thrown: unknown;
    try {
      validate({ body: [] }, options);
    } catch (error) {
      thrown = error;
    }

    expect(thrown).toBeInstanceOf(TypeError);
    expect((thrown as TypeError).message).toBe(
      [
        'Invalid options of validatePageBody.',
        '- at "/allowedWidget": Unknown key "allowedWidget" on the options. Allowed keys: catalog, allowedWidgets, hostEvents, validators. Did you mean "allowedWidgets"?',
        '- at "/hostEvent": Unknown key "hostEvent" on the options. Allowed keys: catalog, allowedWidgets, hostEvents, validators. Did you mean "hostEvents"?',
      ].join('\n'),
    );
  });

  it('checks the keys of the options before the catalog', () => {
    const options = { catalogue: CATALOG } as unknown as ValidatePageBodyOptions;

    let thrown: unknown;
    try {
      validatePageBody({ body: [] }, options);
    } catch (error) {
      thrown = error;
    }

    expect(thrown).toBeInstanceOf(TypeError);
    expect((thrown as TypeError).message).toBe(
      'Invalid options of validatePageBody.\n' +
        '- at "/catalogue": Unknown key "catalogue" on the options. Allowed keys: catalog, allowedWidgets, hostEvents, validators. Did you mean "catalog"?',
    );
  });

  it.each([
    ['nothing', undefined],
    ['null', null],
    ['the string "catalog"', 'catalog'],
    ['an array of 1 item', [CATALOG]],
  ])('throws for options that are %s', (got, options) => {
    let thrown: unknown;
    try {
      validatePageBody({ body: [] }, options as unknown as ValidatePageBodyOptions);
    } catch (error) {
      thrown = error;
    }

    expect(thrown).toBeInstanceOf(TypeError);
    expect((thrown as TypeError).message).toBe(
      `Invalid options of validatePageBody.\n- at "": Expected an object, got ${got}.`,
    );
  });

  it.each([
    [
      'has a state suffix',
      { saveStarted: { events: ['click.busy'] } },
      '- at "/saveStarted/events/0": Invalid widget event at index 0: expected a name that is not empty and has no dot, got the string "click.busy". A dot starts a state suffix.',
    ],
    [
      'is the empty text',
      { saveStarted: { events: ['click', ''] } },
      '- at "/saveStarted/events/1": Invalid widget event at index 1: expected a name that is not empty and has no dot, got the string "".',
    ],
    [
      'is near an event of the catalog',
      { saveStarted: { events: ['clik'] } },
      '- at "/saveStarted/events/0": Invalid widget event at index 0: expected an event of a catalog entry, got the string "clik". Did you mean "click"?',
    ],
    [
      'is an event of no entry of the catalog',
      { saveStarted: {}, rowsFiltered: { events: ['change', 'filter'] } },
      '- at "/rowsFiltered/events/1": Invalid widget event at index 1: expected an event of a catalog entry, got the string "filter".',
    ],
    [
      'is the name of a member of every object',
      { saveStarted: { events: ['toString'] } },
      '- at "/saveStarted/events/0": Invalid widget event at index 0: expected an event of a catalog entry, got the string "toString".',
    ],
  ])('throws for `hostEvents` with a widget event that %s', (_name, hostEvents, fault) => {
    const options = { hostEvents } as unknown as Options;

    let thrown: unknown;
    try {
      validate({ body: [] }, options);
    } catch (error) {
      thrown = error;
    }

    expect(thrown).toBeInstanceOf(TypeError);
    expect((thrown as TypeError).message).toBe(
      `Invalid option "hostEvents" of validatePageBody.\n${fault}`,
    );
  });

  it('lists each widget event that no entry of the catalog has', () => {
    const hostEvents = {
      saveStarted: { events: ['clik', 'load'] },
      rowsFiltered: { events: ['filter'] },
    };

    let thrown: unknown;
    try {
      validate({ body: [] }, { hostEvents });
    } catch (error) {
      thrown = error;
    }

    expect(thrown).toBeInstanceOf(TypeError);
    expect((thrown as TypeError).message).toBe(
      [
        'Invalid option "hostEvents" of validatePageBody.',
        '- at "/saveStarted/events/0": Invalid widget event at index 0: expected an event of a catalog entry, got the string "clik". Did you mean "click"?',
        '- at "/rowsFiltered/events/0": Invalid widget event at index 0: expected an event of a catalog entry, got the string "filter".',
      ].join('\n'),
    );
  });
});
