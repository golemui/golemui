import { describe, expect, it, vi } from 'vitest';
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

/** A catalog with the first value of inputs and with the number of children of layouts. */
const VALUE_CATALOG: AppCatalog = {
  checkbox: { kind: 'input', events: [], defaultValue: { type: 'boolean' } },
  rating: { kind: 'input', events: [], defaultValue: { type: 'integer', minimum: 1 } },
  code: { kind: 'input', events: [], defaultValue: { type: 'string', pattern: '^[0-9]*$' } },
  tags: { kind: 'input', events: [], defaultValue: { type: 'array', items: { type: 'string' } } },
  period: {
    kind: 'input',
    events: [],
    defaultValue: {
      type: 'object',
      properties: { start: { type: 'string', minLength: 5 }, end: { type: 'string' } },
      required: ['start', 'end'],
      additionalProperties: false,
    },
  },
  file: {
    kind: 'input',
    events: [],
    defaultValue: {
      anyOf: [{ $ref: '#/$defs/upload' }, { $ref: '#/$defs/link' }, { type: 'null' }],
    },
    $defs: {
      upload: { type: 'object', properties: { size: { type: 'number' } }, required: ['size'] },
      link: { type: 'object', properties: { url: { type: 'string' } }, required: ['url'] },
    },
  },
  repeater: {
    kind: 'input',
    events: [],
    props: { template: { type: 'object' } },
    defaultValue: { type: 'array', items: { type: 'object' } },
  },
  // An entry with none of the keys says nothing about the first value and the children.
  free: { kind: 'input', events: [] },
  grid: { kind: 'layout', events: [] },
  split: { kind: 'layout', events: [], minChildren: 2, maxChildren: 2 },
  card: { kind: 'layout', events: [], maxChildren: 3 },
  columns: { kind: 'layout', events: [], minChildren: 3 },
  gallery: { kind: 'layout', events: [], minChildren: 2, maxChildren: 4 },
  note: { kind: 'layout', events: [], maxChildren: 1 },
  line: { kind: 'display', events: [] },
};

/** A catalog with the address of an image in a text, in a list, in a union and in a first value. */
const IMAGE_CATALOG: AppCatalog = {
  image: {
    kind: 'display',
    events: [],
    props: {
      src: { type: 'string', minLength: 1, format: 'image-url' },
      alt: { type: 'string' },
    },
  },
  avatars: {
    kind: 'display',
    events: [],
    props: {
      people: {
        type: 'array',
        items: {
          type: 'object',
          properties: { name: { type: 'string' }, photo: { type: 'string', format: 'image-url' } },
        },
      },
      photos: { additionalProperties: { $ref: '#/$defs/photo' } },
      tree: { $ref: '#/$defs/node' },
      picture: {
        anyOf: [
          {
            type: 'object',
            properties: { icon: { type: 'string' }, kind: { const: 'icon' } },
            required: ['icon'],
            additionalProperties: false,
          },
          {
            type: 'object',
            properties: {
              kind: { const: 'image' },
              icon: { type: 'string', format: 'image-url' },
              size: { type: 'number' },
            },
            required: ['kind', 'icon'],
          },
        ],
      },
    },
    $defs: {
      photo: { type: 'string', format: 'image-url' },
      // Both branches fit a node, so each level reads its children by two ways.
      node: {
        anyOf: [
          {
            type: 'object',
            properties: {
              photo: { $ref: '#/$defs/photo' },
              nodes: { type: 'array', items: { $ref: '#/$defs/node' } },
            },
          },
          {
            properties: {
              photo: { $ref: '#/$defs/photo' },
              nodes: { type: 'array', items: { $ref: '#/$defs/node' } },
            },
          },
        ],
      },
    },
  },
  photoPicker: {
    kind: 'input',
    events: [],
    defaultValue: { type: 'string', format: 'image-url' },
  },
};
const IMAGE_ORIGINS = ['https://cdn.example.com', 'http://localhost:4200'];

const HOST_EVENTS = { saveStarted: {}, countriesNeeded: { events: ['load'] } };
const FUNCTIONS = {
  today: {},
  sumOf: { args: [{ name: 'lines', schema: { type: 'array' } }] },
  format: {
    args: [
      { name: 'value', schema: { type: 'number' } },
      { name: 'currency', schema: { enum: ['EUR', 'USD'] }, optional: true },
    ],
  },
  find: {
    args: [
      {
        name: 'query',
        schema: { type: 'object', properties: { id: { type: 'integer' } }, required: ['id'] },
      },
    ],
  },
};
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

/** A heading with a text, and with a uid when the case needs the name of the widget. */
function textOf(text: string, uid?: string) {
  return {
    kind: 'display',
    type: 'heading',
    ...(uid === undefined ? {} : { uid }),
    props: { text },
  };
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

/** An input of `VALUE_CATALOG` with a first value. The path is `value`. */
function inputWith(type: string, defaultValue: unknown) {
  return { kind: 'input', type, path: 'value', defaultValue };
}

/** A layout of `VALUE_CATALOG` with the uid `box` and a number of children. */
function layoutWith(type: string, childCount: number) {
  const children = Array.from({ length: childCount }, () => ({ kind: 'display', type: 'line' }));
  return { kind: 'layout', type, uid: 'box', children };
}

/** An image of `IMAGE_CATALOG` with the uid `logo`. */
function image(src: unknown) {
  return { kind: 'display', type: 'image', uid: 'logo', props: { src } };
}

/** Avatars of `IMAGE_CATALOG` with the uid `team`. */
function avatars(props: object) {
  return { kind: 'display', type: 'avatars', uid: 'team', props };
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
    name: 'a text with a template and other text, for a prop that takes other texts',
    pageBody: { body: [button({ props: { variant: '{{ $form.rank }}ary' } })] },
    issues: [
      issue(
        'INVALID_VALUE',
        '/body/0/props/variant',
        'Invalid prop "variant" of widget "save": expected one of "primary", "secondary", got the string "{{ $form.rank }}ary". The text is compared as it is written. Write the whole value as one {{ }}, such as {{ $form.hour + \':00\' }}.',
      ),
    ],
  },
  {
    name: 'a text that is exactly one template inside a prop value: a form does not evaluate it',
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
      issue(
        'INVALID_VALUE',
        '/body/0/props/items/0/count',
        'Invalid text at "/0/count" in prop "items" of a widget: expected a text with no "{{", got the string "{{ $form.count }}". A form does not evaluate a {{ }} inside a list or an object of a prop. Write the whole prop as one {{ }}.',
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

const NO_FIRST_VALUE = ' Leave out the key "defaultValue" for an input with no first value.';
const NO_BRACES_IN_VALUE = ' A form does not evaluate a {{ }} in a default value, which is data.';

const wrongDefaultValues: WrongPageBody[] = [
  {
    name: 'a first value of another type',
    pageBody: { body: [inputWith('checkbox', 'yes')] },
    options: { catalog: VALUE_CATALOG },
    issues: [
      issue(
        'INVALID_TYPE',
        '/body/0/defaultValue',
        'Invalid "defaultValue" of widget "value": expected a boolean, got the string "yes".',
      ),
    ],
  },
  {
    name: 'a first value outside a limit',
    pageBody: { body: [inputWith('rating', 0)] },
    options: { catalog: VALUE_CATALOG },
    issues: [
      issue(
        'INVALID_VALUE',
        '/body/0/defaultValue',
        'Invalid "defaultValue" of widget "value": expected an integer of 1 or more, got the number 0.',
      ),
    ],
  },
  {
    name: 'the first value null, with the way to write no first value',
    pageBody: { body: [inputWith('checkbox', null)] },
    options: { catalog: VALUE_CATALOG },
    issues: [
      issue(
        'INVALID_TYPE',
        '/body/0/defaultValue',
        `Invalid "defaultValue" of widget "value": expected a boolean, got null.${NO_FIRST_VALUE}`,
      ),
    ],
  },
  {
    name: 'null inside a first value, which is no missing first value',
    pageBody: { body: [inputWith('tags', ['a', null])] },
    options: { catalog: VALUE_CATALOG },
    issues: [
      issue(
        'INVALID_TYPE',
        '/body/0/defaultValue/1',
        'Invalid value at "/1" in "defaultValue" of widget "value": expected a string, got null.',
      ),
    ],
  },
  {
    name: 'three different faults of one first value',
    pageBody: { body: [inputWith('period', { start: 5, finish: '12:00' })] },
    options: { catalog: VALUE_CATALOG },
    issues: [
      issue(
        'INVALID_TYPE',
        '/body/0/defaultValue/start',
        'Invalid value at "/start" in "defaultValue" of widget "value": expected a string of at least 5 characters, got the number 5.',
      ),
      issue(
        'UNKNOWN_KEY',
        '/body/0/defaultValue/finish',
        'Unknown key "finish" on "defaultValue" of widget "value". Allowed keys: start, end.',
      ),
      issue(
        'MISSING_KEY',
        '/body/0/defaultValue/end',
        'Missing required key "end" on "defaultValue" of widget "value".',
      ),
    ],
  },
  {
    name: 'a first value that is one `{{ }}`: one issue, and none about its type or its pattern',
    pageBody: {
      body: [
        { ...inputWith('checkbox', '{{ $form.a }}'), path: 'a' },
        { ...inputWith('code', '{{ $form.a }}'), path: 'b' },
      ],
    },
    options: { catalog: VALUE_CATALOG },
    issues: ['a', 'b'].map((path, index) => {
      return issue(
        'INVALID_VALUE',
        `/body/${index}/defaultValue`,
        `Invalid "defaultValue" of widget "${path}": expected a text with no "{{", got the string "{{ $form.a }}".${NO_BRACES_IN_VALUE}`,
      );
    }),
  },
  {
    name: 'a `{{ }}` inside a first value beside a value of another type',
    pageBody: { body: [inputWith('period', { start: '{{', end: 5 })] },
    options: { catalog: VALUE_CATALOG },
    issues: [
      issue(
        'INVALID_TYPE',
        '/body/0/defaultValue/end',
        'Invalid value at "/end" in "defaultValue" of widget "value": expected a string, got the number 5.',
      ),
      issue(
        'INVALID_VALUE',
        '/body/0/defaultValue/start',
        `Invalid text at "/start" in "defaultValue" of widget "value": expected a text with no "{{", got the string "{{".${NO_BRACES_IN_VALUE}`,
      ),
    ],
  },
  {
    name: 'a `{{ }}` in place of a number inside a union: no issue about the union',
    pageBody: { body: [inputWith('file', { size: '{{ $form.size }}' })] },
    options: { catalog: VALUE_CATALOG },
    issues: [
      issue(
        'INVALID_VALUE',
        '/body/0/defaultValue/size',
        `Invalid text at "/size" in "defaultValue" of widget "value": expected a text with no "{{", got the string "{{ $form.size }}".${NO_BRACES_IN_VALUE}`,
      ),
    ],
  },
  {
    name: 'a wrong first value of a repeater and of an input in its row',
    pageBody: {
      body: [
        {
          kind: 'input',
          type: 'repeater',
          path: 'lines',
          defaultValue: [{ done: true }, 'second'],
          props: { template: grid([{ ...inputWith('checkbox', 1), path: 'lines.items.done' }]) },
        },
      ],
    },
    options: { catalog: VALUE_CATALOG },
    issues: [
      issue(
        'INVALID_TYPE',
        '/body/0/defaultValue/1',
        'Invalid value at "/1" in "defaultValue" of widget "lines": expected an object, got the string "second".',
      ),
      issue(
        'INVALID_TYPE',
        '/body/0/props/template/children/0/defaultValue',
        'Invalid "defaultValue" of widget "lines.items.done": expected a boolean, got the number 1.',
      ),
    ],
  },
];

const COUNTED_CHILDREN =
  ' A widget that "include" or "exclude" hides counts too. One layout widget can hold several of them.';

const wrongChildren: WrongPageBody[] = [
  {
    name: 'a layout with too few children, for each form of the limits',
    pageBody: {
      body: ['split', 'columns', 'gallery'].map((type) => ({ ...layoutWith(type, 1), uid: type })),
    },
    options: { catalog: VALUE_CATALOG },
    issues: [
      issue(
        'INVALID_VALUE',
        '/body/0/children',
        'Invalid "children" of widget "split": expected exactly 2 widgets, got 1 widget.',
      ),
      issue(
        'INVALID_VALUE',
        '/body/1/children',
        'Invalid "children" of widget "columns": expected at least 3 widgets, got 1 widget.',
      ),
      issue(
        'INVALID_VALUE',
        '/body/2/children',
        'Invalid "children" of widget "gallery": expected 2 to 4 widgets, got 1 widget.',
      ),
    ],
  },
  {
    name: 'a layout with too many children, for each form of the limits',
    pageBody: {
      body: [
        { ...layoutWith('split', 3), uid: 'split' },
        { ...layoutWith('card', 4), uid: 'card' },
        { ...layoutWith('gallery', 5), uid: 'gallery' },
        { ...layoutWith('note', 2), uid: 'note' },
      ],
    },
    options: { catalog: VALUE_CATALOG },
    issues: [
      issue(
        'INVALID_VALUE',
        '/body/0/children',
        `Invalid "children" of widget "split": expected exactly 2 widgets, got 3 widgets.${COUNTED_CHILDREN}`,
      ),
      issue(
        'INVALID_VALUE',
        '/body/1/children',
        `Invalid "children" of widget "card": expected at most 3 widgets, got 4 widgets.${COUNTED_CHILDREN}`,
      ),
      issue(
        'INVALID_VALUE',
        '/body/2/children',
        `Invalid "children" of widget "gallery": expected 2 to 4 widgets, got 5 widgets.${COUNTED_CHILDREN}`,
      ),
      issue(
        'INVALID_VALUE',
        '/body/3/children',
        `Invalid "children" of widget "note": expected at most 1 widget, got 2 widgets.${COUNTED_CHILDREN}`,
      ),
    ],
  },
  {
    name: 'a child that a state hides, in the count of a layout inside a layout',
    pageBody: {
      states: { editing: '$form.editing' },
      body: [
        {
          ...layoutWith('grid', 0),
          children: [
            {
              ...layoutWith('split', 2),
              uid: 'inner',
              children: [
                { kind: 'display', type: 'line' },
                { kind: 'display', type: 'line', include: { in: ['editing'] } },
                { kind: 'display', type: 'line', exclude: { from: ['editing'] } },
              ],
            },
          ],
        },
      ],
    },
    options: { catalog: VALUE_CATALOG },
    issues: [
      issue(
        'INVALID_VALUE',
        '/body/0/children/0/children',
        `Invalid "children" of widget "inner": expected exactly 2 widgets, got 3 widgets.${COUNTED_CHILDREN}`,
      ),
    ],
  },
  {
    name: 'the number of children of a row template',
    pageBody: { body: [repeaterWithTemplate('lines', layoutWith('split', 1))] },
    options: { catalog: VALUE_CATALOG },
    issues: [
      issue(
        'INVALID_VALUE',
        '/body/0/props/template/children',
        'Invalid "children" of widget "box": expected exactly 2 widgets, got 1 widget.',
      ),
    ],
  },
  {
    name: 'a type of another kind: only the issue about the kind',
    pageBody: {
      body: [
        { kind: 'display', type: 'split', uid: 'a' },
        { ...layoutWith('checkbox', 5), uid: 'b' },
        { ...inputWith('split', 5), uid: 'c' },
      ],
    },
    options: { catalog: VALUE_CATALOG },
    issues: [
      issue(
        'INVALID_VALUE',
        '/body/0/kind',
        'Invalid value of "kind" on widget "a": expected "layout", the kind of the widget type "split", got the string "display".',
      ),
      issue(
        'INVALID_VALUE',
        '/body/1/kind',
        'Invalid value of "kind" on widget "b": expected "input", the kind of the widget type "checkbox", got the string "layout".',
      ),
      issue(
        'INVALID_VALUE',
        '/body/2/kind',
        'Invalid value of "kind" on widget "c": expected "layout", the kind of the widget type "split", got the string "input".',
      ),
    ],
  },
];

const ALLOWED_ORIGINS =
  ' Allowed origins: https://cdn.example.com, http://localhost:4200. An address with no origin, such as "/photo.png", and a data: address of an image pass too.';

/** The issue about the address of an image. */
function imageIssue(path: string, owner: string, fault: string, allowed = ALLOWED_ORIGINS) {
  const message = `The image address in ${owner} is not allowed: ${fault}.${allowed}`;
  return issue('ORIGIN_NOT_ALLOWED', path, message);
}

const wrongImages: WrongPageBody[] = [
  {
    name: 'an image from an origin that the host does not list, with and without a state suffix',
    pageBody: {
      states: { dark: 'true' },
      body: [
        {
          ...image('https://evil.example.com/x.png'),
          props: {
            src: 'https://evil.example.com/x.png',
            'src.dark': 'http://cdn.example.com/x.png',
          },
        },
      ],
    },
    options: { catalog: IMAGE_CATALOG, imageOrigins: IMAGE_ORIGINS },
    issues: [
      imageIssue(
        '/body/0/props/src',
        'prop "src" of widget "logo"',
        'it has the origin "https://evil.example.com"',
      ),
      imageIssue(
        '/body/0/props/src.dark',
        'prop "src.dark" of widget "logo"',
        'it has the origin "http://cdn.example.com"',
      ),
    ],
  },
  {
    name: 'an image from another origin when the host allows none',
    pageBody: { body: [image('//cdn.example.com/x.png')] },
    options: { catalog: IMAGE_CATALOG, imageOrigins: [] },
    issues: [
      imageIssue(
        '/body/0/props/src',
        'prop "src" of widget "logo"',
        'it has the origin "https://cdn.example.com"',
        ' The host allows no origin. An address with no origin, such as "/photo.png", and a data: address of an image pass.',
      ),
    ],
  },
  {
    name: 'an image with an expression after a server that the host does not list',
    pageBody: { body: [image('https://evil.example.com/x.png?card={{ $form.card }}')] },
    options: { catalog: IMAGE_CATALOG, imageOrigins: IMAGE_ORIGINS },
    issues: [
      imageIssue(
        '/body/0/props/src',
        'prop "src" of widget "logo"',
        'it has the origin "https://evil.example.com"',
      ),
    ],
  },
  {
    name: 'two images of one list, and a value of a wrong type beside them',
    pageBody: {
      body: [
        avatars({
          people: [
            { name: 5, photo: 'https://a.example.com/1.png' },
            { name: 'Eva', photo: '/2.png' },
            { photo: 'blob:https://cdn.example.com/3' },
          ],
        }),
      ],
    },
    options: { catalog: IMAGE_CATALOG, imageOrigins: IMAGE_ORIGINS },
    issues: [
      issue(
        'INVALID_TYPE',
        '/body/0/props/people/0/name',
        'Invalid value at "/0/name" in prop "people" of widget "team": expected a string, got the number 5.',
      ),
      imageIssue(
        '/body/0/props/people/0/photo',
        'the value at "/0/photo" in prop "people" of widget "team"',
        'it has the origin "https://a.example.com"',
      ),
      imageIssue(
        '/body/0/props/people/2/photo',
        'the value at "/2/photo" in prop "people" of widget "team"',
        'it has the scheme "blob:"',
      ),
    ],
  },
  {
    name: 'an image below a key that the shape does not name, also a name that every object has',
    pageBody: {
      body: [
        avatars({
          photos: { eva: 'https://a.example.com/1.png', constructor: 'https://b.example.com' },
        }),
      ],
    },
    options: { catalog: IMAGE_CATALOG, imageOrigins: IMAGE_ORIGINS },
    issues: [
      imageIssue(
        '/body/0/props/photos/eva',
        'the value at "/eva" in prop "photos" of widget "team"',
        'it has the origin "https://a.example.com"',
      ),
      imageIssue(
        '/body/0/props/photos/constructor',
        'the value at "/constructor" in prop "photos" of widget "team"',
        'it has the origin "https://b.example.com"',
      ),
    ],
  },
  {
    name: 'an image in the row template of a repeater',
    pageBody: {
      body: [
        {
          kind: 'input',
          type: 'repeater',
          path: 'lines',
          props: {
            template: {
              kind: 'layout',
              type: 'grid',
              children: [image('https://a.example.com/{{ $item.photo }}')],
            },
          },
        },
      ],
    },
    options: { catalog: { ...CATALOG, ...IMAGE_CATALOG }, imageOrigins: IMAGE_ORIGINS },
    issues: [
      imageIssue(
        '/body/0/props/template/children/0/props/src',
        'prop "src" of widget "logo"',
        'it has the origin "https://a.example.com"',
      ),
    ],
  },
  {
    name: 'an address with an expression in its server when the host allows no origin',
    pageBody: { body: [image('https://evil.example.com{{ $form.path }}')] },
    options: { catalog: IMAGE_CATALOG, imageOrigins: [] },
    issues: [
      imageIssue(
        '/body/0/props/src',
        'prop "src" of widget "logo"',
        'it starts with "https:"',
        ' The host allows no origin. An address with no origin, such as "/photo.png", and a data: address of an image pass.',
      ),
    ],
  },
  {
    name: 'null in place of the address of an image: only the issue about its type',
    pageBody: { body: [image(null)] },
    options: { catalog: IMAGE_CATALOG, imageOrigins: [] },
    issues: [
      issue(
        'INVALID_TYPE',
        '/body/0/props/src',
        'Invalid prop "src" of widget "logo": expected a string of at least 1 character, got null.',
      ),
    ],
  },
  {
    name: 'a list in place of the address of an image, which a browser reads as one text',
    pageBody: { body: [image(['https://a.example.com/1.png'])] },
    options: { catalog: IMAGE_CATALOG, imageOrigins: IMAGE_ORIGINS },
    issues: [
      issue(
        'INVALID_TYPE',
        '/body/0/props/src',
        'Invalid prop "src" of widget "logo": expected a string of at least 1 character, got an array of 1 item.',
      ),
      imageIssue(
        '/body/0/props/src',
        'prop "src" of widget "logo"',
        'it has the origin "https://a.example.com"',
      ),
    ],
  },
  {
    name: 'an image that two branches of a union read, one time',
    pageBody: {
      body: [avatars({ tree: { nodes: [{ photo: 'https://a.example.com/1.png' }] } })],
    },
    options: { catalog: IMAGE_CATALOG, imageOrigins: IMAGE_ORIGINS },
    issues: [
      imageIssue(
        '/body/0/props/tree/nodes/0/photo',
        'the value at "/nodes/0/photo" in prop "tree" of widget "team"',
        'it has the origin "https://a.example.com"',
      ),
    ],
  },
  {
    name: 'the branch of a union that the value fits, also with a `{{ }}` in place of a number',
    pageBody: {
      body: [
        avatars({
          picture: { kind: 'image', icon: 'https://a.example.com/1.png', size: '{{ 1 }}' },
        }),
      ],
    },
    options: { catalog: IMAGE_CATALOG, imageOrigins: IMAGE_ORIGINS },
    issues: [
      issue(
        'INVALID_VALUE',
        '/body/0/props/picture',
        'Invalid prop "picture" of widget "team": expected an object, got an object that fits none of the 2 object shapes. Shape 1: wrong value at "/kind" (expected "icon", got the string "image"), unknown key "size". Shape 2: wrong value at "/size" (expected a number, got the string "{{ 1 }}").',
      ),
      imageIssue(
        '/body/0/props/picture/icon',
        'the value at "/icon" in prop "picture" of widget "team"',
        'it has the origin "https://a.example.com"',
      ),
      issue(
        'INVALID_VALUE',
        '/body/0/props/picture/size',
        'Invalid text at "/size" in prop "picture" of widget "team": expected a text with no "{{", got the string "{{ 1 }}". A form does not evaluate a {{ }} inside a list or an object of a prop. Write the whole prop as one {{ }}.',
      ),
    ],
  },
  {
    name: 'an image in the first value of an input',
    pageBody: {
      body: [
        {
          kind: 'input',
          type: 'photoPicker',
          path: 'photo',
          defaultValue: 'https://a.example.com/1.png',
        },
      ],
    },
    options: { catalog: IMAGE_CATALOG, imageOrigins: IMAGE_ORIGINS },
    issues: [
      imageIssue(
        '/body/0/defaultValue',
        '"defaultValue" of widget "photo"',
        'it has the origin "https://a.example.com"',
      ),
    ],
  },
  {
    name: 'an empty address: only the issue about its length',
    pageBody: { body: [image('')] },
    options: { catalog: IMAGE_CATALOG, imageOrigins: [] },
    issues: [
      issue(
        'INVALID_VALUE',
        '/body/0/props/src',
        'Invalid prop "src" of widget "logo": expected a string of at least 1 character, got 0 characters.',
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

/** The words of this JavaScript engine for a wrong regular expression. Each engine has its own. */
function reasonOfEngine(pattern: string): string {
  try {
    new RegExp(pattern);
  } catch (error) {
    return (error as SyntaxError).message.split(': ').at(-1) ?? '';
  }
  throw new Error(`${pattern} is a right regular expression.`);
}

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
    name: 'a rule that is no regular expression, in the validator of an input and of a state',
    pageBody: {
      states: { business: 'true' },
      body: [
        textinput('code', { validator: { type: 'string', pattern: '[a-' } }),
        grid([
          textinput('vat', {
            uid: 'vatNumber',
            'validator.business': { type: 'string', required: true, pattern: '(?i)es[0-9]+' },
          }),
        ]),
      ],
    },
    options: { validators: { string: { regularExpressions: ['pattern'] } } },
    issues: [
      issue(
        'INVALID_VALUE',
        '/body/0/validator/pattern',
        `Invalid rule "pattern" on widget "code": expected the text of a JavaScript regular expression, got the string "[a-". The reason: ${reasonOfEngine('[a-')}.`,
      ),
      issue(
        'INVALID_VALUE',
        '/body/1/children/0/validator.business/pattern',
        `Invalid rule "pattern" on widget "vatNumber": expected the text of a JavaScript regular expression, got the string "(?i)es[0-9]+". The reason: ${reasonOfEngine('(?i)es[0-9]+')}.`,
      ),
    ],
  },
  {
    name: 'a rule that is a regular expression, with a value that is no text',
    pageBody: {
      body: [
        textinput('code', { validator: { type: 'string', pattern: 5 } }),
        textinput('vat', { validator: { type: 'string', pattern: ['^ES'] } }),
      ],
    },
    options: { validators: { string: { regularExpressions: ['pattern'] } } },
    issues: [
      issue(
        'INVALID_TYPE',
        '/body/0/validator/pattern',
        'Invalid rule "pattern" on widget "code": expected the text of a JavaScript regular expression, got the number 5.',
      ),
      issue(
        'INVALID_TYPE',
        '/body/1/validator/pattern',
        'Invalid rule "pattern" on widget "vat": expected the text of a JavaScript regular expression, got an array of 1 item.',
      ),
    ],
  },
  {
    name: 'a rule that is no regular expression beside an unknown rule',
    pageBody: {
      body: [textinput('code', { validator: { type: 'string', pattern: 'a**', minLenght: 2 } })],
    },
    options: {
      validators: {
        string: { rules: ['pattern', 'minLength'], regularExpressions: ['pattern'] },
      },
    },
    issues: [
      issue(
        'INVALID_VALUE',
        '/body/0/validator/pattern',
        `Invalid rule "pattern" on widget "code": expected the text of a JavaScript regular expression, got the string "a**". The reason: ${reasonOfEngine('a**')}.`,
      ),
      issue(
        'UNKNOWN_VALIDATOR',
        '/body/0/validator/minLenght',
        'Unknown rule "minLenght" of the validator type "string" on widget "code". Rules of that type: pattern, minLength. Did you mean "minLength"?',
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

const IN_PARENTHESES =
  'a form reads the expression of a state in parentheses, and it refuses that text.';
const JOINED =
  'a form joins the expression of a state with the expressions of the states above it, each in parentheses and with "&&" between them, and it refuses that text.';

const EMPTY_END = 'nothing stands after a ";", so that part is always undefined. Delete the ";".';
const ROW_INDEX =
  'a form reads a row by its index, such as $form.lines[0] for $form.lines.items, and it refuses that text.';

/** A rule with that number of comparisons, which each read a key of a row. */
function comparisons(rowPath: string, count: number): string {
  return Array.from({ length: count }, (_unused, index) => {
    return `$form.${rowPath}.f${index}===1`;
  }).join('||');
}

/** A valid expression of a state with exactly that number of characters. */
function stateOfLength(length: number): string {
  return `$form.a === '${'x'.repeat(length - 14)}'`;
}

const wrongExpressions: WrongPageBody[] = [
  {
    name: 'an expression that does not parse',
    pageBody: { body: [textOf('Hello {{ $form. }}')] },
    issues: [
      issue(
        'INVALID_EXPRESSION',
        '/body/0/props/text',
        'Invalid expression "$form." in prop "text" of a widget: The expression does not parse: Unexpected token at 1:6.',
      ),
    ],
  },
  {
    name: 'an expression that writes into the data, and one that calls a name',
    pageBody: {
      body: [
        textOf('{{ $form.lines.push(1) }}', 'a'),
        textOf('{{ $form.a = 1 }}', 'b'),
        textOf('{{ alert(1) }}', 'c'),
      ],
    },
    issues: [
      issue(
        'INVALID_EXPRESSION',
        '/body/0/props/text',
        'Invalid expression "$form.lines.push(1)" in prop "text" of widget "a": The method "push" changes the array in place, so it writes into the data. Expressions can only read.',
      ),
      issue(
        'INVALID_EXPRESSION',
        '/body/1/props/text',
        'Invalid expression "$form.a = 1" in prop "text" of widget "b": The assignment "=" writes into the data. Expressions can only read.',
      ),
      issue(
        'INVALID_EXPRESSION',
        '/body/2/props/text',
        'Invalid expression "alert(1)" in prop "text" of widget "c": Rejected call: the callee is the name "alert". Only $fn.<name>(...), $log(...) and the allowed methods can be called.',
      ),
    ],
  },
  {
    name: 'an expression above a limit of the strict check of a form',
    pageBody: {
      body: [
        textOf(`{{ ${'$form.a + '.repeat(40)}1 }}`, 'long'),
        textOf(`{{ ${'['.repeat(30)}1${']'.repeat(30)} }}`, 'deep'),
        textOf(`{{ [${'1,'.repeat(80)}1] }}`, 'large'),
      ],
    },
    issues: [
      issue(
        'INVALID_EXPRESSION',
        '/body/0/props/text',
        'Invalid expression "$form.a + $form.a + $form.a + $form.a + ..." in prop "text" of widget "long": The expression has 401 characters. The limit is 400.',
      ),
      issue(
        'INVALID_EXPRESSION',
        '/body/1/props/text',
        'Invalid expression "[[[[[[[[[[[[[[[[[[[[[[[[[[[[[[1]]]]]]]]]..." in prop "text" of widget "deep": The expression has an AST depth of 31. The limit is 30.',
      ),
      issue(
        'INVALID_EXPRESSION',
        '/body/2/props/text',
        'Invalid expression "[1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1..." in prop "text" of widget "large": The expression has 82 AST nodes. The limit is 80.',
      ),
    ],
  },
  {
    name: 'an empty expression',
    pageBody: {
      states: { a: '', b: '  ' },
      body: [textOf('A {{ }} and {{}}'), textinput('name', { 'label.a': '{{   }}' })],
    },
    issues: [
      issue(
        'INVALID_EXPRESSION',
        '/states/a',
        'Invalid expression in state "a" of the page body: the expression is empty.',
      ),
      issue(
        'INVALID_EXPRESSION',
        '/states/b',
        'Invalid expression in state "b" of the page body: the expression is empty.',
      ),
      issue(
        'INVALID_EXPRESSION',
        '/body/0/props/text',
        'Invalid expression in prop "text" of a widget: the {{ }} at index 2 is empty.',
      ),
      issue(
        'INVALID_EXPRESSION',
        '/body/0/props/text',
        'Invalid expression in prop "text" of a widget: the {{ }} at index 12 is empty.',
      ),
      issue(
        'INVALID_EXPRESSION',
        '/body/1/label.a',
        'Invalid expression in "label.a" of widget "name": the {{ }} at index 0 is empty.',
      ),
    ],
  },
  {
    name: 'a `{{` with no `}}` after it',
    pageBody: {
      body: [textOf('{{ $form.a }} and {{ $form.b'), textinput('name', { label: 'Name {{' })],
    },
    issues: [
      issue(
        'INVALID_EXPRESSION',
        '/body/0/props/text',
        'Invalid expression in prop "text" of a widget: the "{{" at index 18 has no "}}" after it, so the app shows it as text.',
      ),
      issue(
        'INVALID_EXPRESSION',
        '/body/1/label',
        'Invalid expression in "label" of widget "name": the "{{" at index 5 has no "}}" after it, so the app shows it as text.',
      ),
    ],
  },
  {
    name: 'an expression that holds `}}`',
    // A template ends at the first `}}`, so the expression is cut there.
    pageBody: {
      body: [textOf('{{ {a: {b: 1}}.a }}', 'a'), textOf("{{ $form.a ? '}}' : '' }}", 'b')],
    },
    issues: [
      issue(
        'INVALID_EXPRESSION',
        '/body/0/props/text',
        'Invalid expression "{a: {b: 1" in prop "text" of widget "a": The expression does not parse: Unclosed { at 1:10. A {{ }} ends at the first "}}". Write a space between two closing braces of the expression.',
      ),
      issue(
        'INVALID_EXPRESSION',
        '/body/1/props/text',
        'Invalid expression "$form.a ? \'" in prop "text" of widget "b": The expression does not parse: Bad string at 1:12. A {{ }} ends at the first "}}". Write a space between two closing braces of the expression.',
      ),
    ],
  },
  {
    name: 'a wrong expression with `}}` in the text after it: the braces are not the cause',
    pageBody: {
      body: [
        textOf('{{ $form.a + }} and }} more', 'a'),
        textOf('{{ $form.a = 1 }}}', 'b'),
        textOf("{{ $form.a + 'it\\'s {' + }} }}", 'c'),
        textOf('{{ { a: 1 }.a = 2 }} }}', 'd'),
        textOf('{{ { a: $form.a }} and more', 'e'),
        textOf('{{ { a: $form.a }} and {{ $form.b }}', 'f'),
      ],
    },
    issues: [
      issue(
        'INVALID_EXPRESSION',
        '/body/0/props/text',
        'Invalid expression "$form.a +" in prop "text" of widget "a": The expression does not parse: Unexpected token at 1:9.',
      ),
      issue(
        'INVALID_EXPRESSION',
        '/body/1/props/text',
        'Invalid expression "$form.a = 1" in prop "text" of widget "b": The assignment "=" writes into the data. Expressions can only read.',
      ),
      issue(
        'INVALID_EXPRESSION',
        '/body/2/props/text',
        'Invalid expression "$form.a + \'it\\\\\'s {\' +" in prop "text" of widget "c": The expression does not parse: Unexpected token at 1:21.',
      ),
      issue(
        'INVALID_EXPRESSION',
        '/body/3/props/text',
        'Invalid expression "{ a: 1 }.a = 2" in prop "text" of widget "d": The assignment "=" writes into the data. Expressions can only read.',
      ),
      issue(
        'INVALID_EXPRESSION',
        '/body/4/props/text',
        'Invalid expression "{ a: $form.a" in prop "text" of widget "e": The expression does not parse: Unclosed { at 1:13.',
      ),
      issue(
        'INVALID_EXPRESSION',
        '/body/5/props/text',
        'Invalid expression "{ a: $form.a" in prop "text" of widget "f": The expression does not parse: Unclosed { at 1:13.',
      ),
    ],
  },
  {
    name: 'an expression with nothing after its last `;`',
    pageBody: {
      states: { open: '$form.open === true;' },
      body: [
        textinput('name', {
          label: 'A {{ $form.a; }}',
          include: { when: '$form.a; $form.b;' },
          validator: { type: 'string', min: '{{ $form.min; }}' },
        }),
        custom({ uid: 'data', props: { title: { key: 'a', params: { n: '$form.n;' } } } }),
        textOf('{{ $form.lines.map((line) => (line.name;)) }}', 'names'),
      ],
    },
    issues: [
      issue(
        'INVALID_EXPRESSION',
        '/states/open',
        `Invalid expression "$form.open === true;" in state "open" of the page body: ${EMPTY_END}`,
      ),
      issue(
        'INVALID_EXPRESSION',
        '/body/0/label',
        `Invalid expression "$form.a;" in "label" of widget "name": ${EMPTY_END}`,
      ),
      issue(
        'INVALID_EXPRESSION',
        '/body/0/include/when',
        `Invalid expression "$form.a; $form.b;" in "when" of "include" of widget "name": ${EMPTY_END}`,
      ),
      issue(
        'INVALID_EXPRESSION',
        '/body/0/validator/min',
        `Invalid expression "$form.min;" in the value "min" of "validator" of widget "name": ${EMPTY_END}`,
      ),
      issue(
        'INVALID_EXPRESSION',
        '/body/1/props/title/params/n',
        `Invalid expression "$form.n;" in the param "n" of prop "title" of widget "data": ${EMPTY_END}`,
      ),
      issue(
        'INVALID_EXPRESSION',
        '/body/2/props/text',
        `Invalid expression "$form.lines.map((line) => (line.name;))" in prop "text" of widget "names": ${EMPTY_END}`,
      ),
    ],
  },
  {
    name: 'an expression with nothing after the `:` of a condition',
    pageBody: {
      states: { open: '$form.vip ? true :' },
      body: [
        textinput('name', { label: "{{ $form.vip ? 'VIP' : }} {{ ($form.a ? 1 :) + 1; }}" }),
        textOf("{{ $form.vip ? 'VIP' : '' }}", 'vip'),
      ],
    },
    issues: [
      issue(
        'INVALID_EXPRESSION',
        '/states/open',
        'Invalid expression "$form.vip ? true :" in state "open" of the page body: nothing stands after a ":", so that part is always undefined. Write a value there, such as false.',
      ),
      issue(
        'INVALID_EXPRESSION',
        '/body/0/label',
        `Invalid expression "$form.vip ? 'VIP' :" in "label" of widget "name": nothing stands after a ":", so that part is always undefined. Write a value there, such as ''.`,
      ),
      issue(
        'INVALID_EXPRESSION',
        '/body/0/label',
        `Invalid expression "($form.a ? 1 :) + 1;" in "label" of widget "name": ${EMPTY_END}`,
      ),
    ],
  },
  {
    name: 'a rule in the row of a repeater whose path has a fault, with the index of the row around it',
    pageBody: {
      body: [
        repeater('lines', [
          repeater('lines.items..taxes', [
            button({ include: { when: comparisons('lines.items', 11) } }),
          ]),
        ]),
      ],
    },
    issues: [
      issue(
        'INVALID_VALUE',
        '/body/0/props/template/children/0/path',
        'Invalid value of "path" on widget "lines.items..taxes": expected keys joined by single dots, such as "address.city", got the string "lines.items..taxes".',
      ),
      issue(
        'INVALID_EXPRESSION',
        '/body/0/props/template/children/0/props/template/children/0/include/when',
        `Invalid expression "$form.lines.items.f0===1||$form.lines.it..." in "when" of "include" of widget "save": ${ROW_INDEX} The expression has 87 AST nodes. The limit is 80.`,
      ),
    ],
  },
  {
    name: 'a rule in a row that a form refuses with the index of the row',
    // With `[0]` in the place of `.items`, each comparison has one more part for each repeater.
    pageBody: {
      body: [
        repeater('lines', [
          textinput('lines.items.name', { include: { when: comparisons('lines.items', 11) } }),
          repeater('lines.items.parts', [
            button({ exclude: { when: comparisons('lines.items.parts.items', 8) } }),
          ]),
        ]),
      ],
    },
    issues: [
      issue(
        'INVALID_EXPRESSION',
        '/body/0/props/template/children/0/include/when',
        `Invalid expression "$form.lines.items.f0===1||$form.lines.it..." in "when" of "include" of widget "lines.items.name": ${ROW_INDEX} The expression has 87 AST nodes. The limit is 80.`,
      ),
      issue(
        'INVALID_EXPRESSION',
        '/body/0/props/template/children/1/props/template/children/0/exclude/when',
        `Invalid expression "$form.lines.items.parts.items.f0===1||$f..." in "when" of "exclude" of widget "save": ${ROW_INDEX} The expression has 87 AST nodes. The limit is 80.`,
      ),
    ],
  },
  {
    name: 'a form that the check of a form accepts and its compiler refuses',
    pageBody: {
      body: [
        textOf('{{ () }}', 'a'),
        textOf('{{ $fn.sum(1,,2) }}', 'b'),
        textOf('{{ $form.a[] }}', 'c'),
        textOf('{{ $form.a + (()) }}', 'd'),
      ],
    },
    issues: [
      issue(
        'INVALID_EXPRESSION',
        '/body/0/props/text',
        'Invalid expression "()" in prop "text" of widget "a": it has parentheses with nothing between them.',
      ),
      issue(
        'INVALID_EXPRESSION',
        '/body/1/props/text',
        'Invalid expression "$fn.sum(1,,2)" in prop "text" of widget "b": a call has an empty place between two commas.',
      ),
      issue(
        'INVALID_EXPRESSION',
        '/body/2/props/text',
        'Invalid expression "$form.a[]" in prop "text" of widget "c": a read with brackets has no key.',
      ),
      issue(
        'INVALID_EXPRESSION',
        '/body/3/props/text',
        'Invalid expression "$form.a + (())" in prop "text" of widget "d": it has parentheses with nothing between them.',
      ),
    ],
  },
  {
    name: 'a `when` or a state that never gives `true` or `false`',
    pageBody: {
      states: {
        a: '$form.count + 1',
        b: "$form.a ? 'x' : 'y'",
        c: "'a' || 'b'",
        d: '($form.a, 1)',
        e: '-$form.a',
      },
      body: [
        textinput('name', {
          include: { when: "'yes'" },
          exclude: { when: 'null' },
          disabled: { when: '[1]' },
          'readonly.a': { when: '`${$form.a}`' },
        }),
        textinput('other', {
          include: { when: '{ a: 1 }' },
          exclude: { when: 'undefined' },
          disabled: { when: '() => true' },
          readonly: { when: 'typeof $form.a' },
        }),
      ],
    },
    issues: [
      issue(
        'INVALID_EXPRESSION',
        '/states/a',
        'Invalid expression "$form.count + 1" in state "a" of the page body: the result is never true or false, and only the result true counts. Compare a value, such as $form.name !== \'\'.',
      ),
      issue(
        'INVALID_EXPRESSION',
        '/states/b',
        "Invalid expression \"$form.a ? 'x' : 'y'\" in state \"b\" of the page body: the result is never true or false, and only the result true counts. Compare a value, such as $form.name !== ''.",
      ),
      issue(
        'INVALID_EXPRESSION',
        '/states/c',
        "Invalid expression \"'a' || 'b'\" in state \"c\" of the page body: the result is never true or false, and only the result true counts. Compare a value, such as $form.name !== ''.",
      ),
      issue(
        'INVALID_EXPRESSION',
        '/states/d',
        'Invalid expression "($form.a, 1)" in state "d" of the page body: the result is never true or false, and only the result true counts. Compare a value, such as $form.name !== \'\'.',
      ),
      issue(
        'INVALID_EXPRESSION',
        '/states/e',
        'Invalid expression "-$form.a" in state "e" of the page body: the result is never true or false, and only the result true counts. Compare a value, such as $form.name !== \'\'.',
      ),
      issue(
        'INVALID_EXPRESSION',
        '/body/0/include/when',
        'Invalid expression "\'yes\'" in "when" of "include" of widget "name": the result is never true or false, and only the result true counts. Compare a value, such as $form.name !== \'\'.',
      ),
      issue(
        'INVALID_EXPRESSION',
        '/body/0/exclude/when',
        'Invalid expression "null" in "when" of "exclude" of widget "name": the result is never true or false, and only the result true counts. Compare a value, such as $form.name !== \'\'.',
      ),
      issue(
        'INVALID_EXPRESSION',
        '/body/0/disabled/when',
        'Invalid expression "[1]" in "when" of "disabled" of widget "name": the result is never true or false, and only the result true counts. Compare a value, such as $form.name !== \'\'.',
      ),
      issue(
        'INVALID_EXPRESSION',
        '/body/0/readonly.a/when',
        'Invalid expression "`${$form.a}`" in "when" of "readonly.a" of widget "name": the result is never true or false, and only the result true counts. Compare a value, such as $form.name !== \'\'.',
      ),
      issue(
        'INVALID_EXPRESSION',
        '/body/1/include/when',
        'Invalid expression "{ a: 1 }" in "when" of "include" of widget "other": the result is never true or false, and only the result true counts. Compare a value, such as $form.name !== \'\'.',
      ),
      issue(
        'INVALID_EXPRESSION',
        '/body/1/exclude/when',
        'Invalid expression "undefined" in "when" of "exclude" of widget "other": the result is never true or false, and only the result true counts. Compare a value, such as $form.name !== \'\'.',
      ),
      issue(
        'INVALID_EXPRESSION',
        '/body/1/disabled/when',
        'Invalid expression "() => true" in "when" of "disabled" of widget "other": the result is never true or false, and only the result true counts. Compare a value, such as $form.name !== \'\'.',
      ),
      issue(
        'INVALID_EXPRESSION',
        '/body/1/readonly/when',
        'Invalid expression "typeof $form.a" in "when" of "readonly" of widget "other": the result is never true or false, and only the result true counts. Compare a value, such as $form.name !== \'\'.',
      ),
    ],
  },
  {
    name: 'a `when` or a state with braces',
    pageBody: {
      states: { a: '{{ $form.a }}' },
      body: [textinput('name', { include: { when: ' {{ $form.a === 1 }}' } })],
    },
    issues: [
      issue(
        'INVALID_EXPRESSION',
        '/states/a',
        'Invalid expression "{{ $form.a }}" in state "a" of the page body: This object literal entry is not supported in expressions. Write this expression with no {{ }}.',
      ),
      issue(
        'INVALID_EXPRESSION',
        '/body/0/include/when',
        'Invalid expression " {{ $form.a === 1 }}" in "when" of "include" of widget "name": This object literal entry is not supported in expressions. Write this expression with no {{ }}.',
      ),
    ],
  },
  {
    name: 'a name with no `$`',
    pageBody: {
      body: [
        textOf('{{ name }}', 'a'),
        textOf('{{ form.name + item }}', 'b'),
        textOf('{{ Math.PI }}', 'c'),
      ],
    },
    issues: [
      issue(
        'ROOT_NOT_ALLOWED',
        '/body/0/props/text',
        'The expression "name" in prop "text" of widget "a" reads the name "name", which does not exist. An expression reads scope roots, such as $form, and the parameters of its arrow functions. For a value that no root gives, ask the host for a function of $fn.',
      ),
      issue(
        'ROOT_NOT_ALLOWED',
        '/body/1/props/text',
        'The expression "form.name + item" in prop "text" of widget "b" reads the name "form", which does not exist. An expression reads scope roots, such as $form, and the parameters of its arrow functions. Did you mean "$form"?',
      ),
      issue(
        'ROOT_NOT_ALLOWED',
        '/body/1/props/text',
        'The expression "form.name + item" in prop "text" of widget "b" reads the name "item", which does not exist. An expression reads scope roots, such as $form, and the parameters of its arrow functions. Only a widget in the row template of a repeater reads $item.',
      ),
      issue(
        'ROOT_NOT_ALLOWED',
        '/body/2/props/text',
        'The expression "Math.PI" in prop "text" of widget "c" reads the name "Math", which does not exist. An expression reads scope roots, such as $form, and the parameters of its arrow functions. For a value that no root gives, ask the host for a function of $fn.',
      ),
    ],
  },
  {
    name: 'a name that one expression reads two times',
    pageBody: { body: [textOf('{{ name + name.first }}')] },
    issues: [
      issue(
        'ROOT_NOT_ALLOWED',
        '/body/0/props/text',
        'The expression "name + name.first" in prop "text" of a widget reads the name "name", which does not exist. An expression reads scope roots, such as $form, and the parameters of its arrow functions. For a value that no root gives, ask the host for a function of $fn.',
      ),
    ],
  },
  {
    name: '`$item` and `$index` outside the row template of a repeater',
    pageBody: {
      states: { first: '$index === 0' },
      body: [
        textOf('{{ $item.name }} {{ $index }}'),
        repeater('lines', [textinput('lines.items.a', { label: '{{ $index }}' })]),
      ],
    },
    issues: [
      issue(
        'ROOT_NOT_ALLOWED',
        '/states/first',
        'The expression "$index === 0" in state "first" of the page body reads "$index", and only a widget in the row template of a repeater reads it.',
      ),
      issue(
        'ROOT_NOT_ALLOWED',
        '/body/0/props/text',
        'The expression "$item.name" in prop "text" of a widget reads "$item", and only a widget in the row template of a repeater reads it.',
      ),
      issue(
        'ROOT_NOT_ALLOWED',
        '/body/0/props/text',
        'The expression "$index" in prop "text" of a widget reads "$index", and only a widget in the row template of a repeater reads it.',
      ),
    ],
  },
  {
    name: 'a name that is no scope root of the host',
    pageBody: {
      body: [
        textOf('{{ $app.user }} {{ $meta.user }}', 'a'),
        textOf('{{ $forms.name }}', 'b'),
        textOf('{{ $event.data }}', 'c'),
      ],
    },
    options: { scopeRoots: ['meta'] },
    issues: [
      issue(
        'ROOT_NOT_ALLOWED',
        '/body/0/props/text',
        'The expression "$app.user" in prop "text" of widget "a" reads "$app", and a page body cannot read it. A page body reads $form, $errors, $formIsInvalid, $fn, $log and $meta.',
      ),
      issue(
        'ROOT_NOT_ALLOWED',
        '/body/1/props/text',
        'The expression "$forms.name" in prop "text" of widget "b" reads "$forms", and a page body cannot read it. A page body reads $form, $errors, $formIsInvalid, $fn, $log and $meta. Did you mean "$form"?',
      ),
      issue(
        'ROOT_NOT_ALLOWED',
        '/body/2/props/text',
        'The expression "$event.data" in prop "text" of widget "c" reads "$event", and a page body cannot read it. A page body reads $form, $errors, $formIsInvalid, $fn, $log and $meta.',
      ),
    ],
  },
  {
    name: '`$meta` when the list of the scope roots is empty',
    pageBody: { body: [textOf('{{ $meta.user }}')] },
    options: { scopeRoots: [] },
    issues: [
      issue(
        'ROOT_NOT_ALLOWED',
        '/body/0/props/text',
        'The expression "$meta.user" in prop "text" of a widget reads "$meta", and a page body cannot read it. A page body reads $form, $errors, $formIsInvalid, $fn and $log.',
      ),
    ],
  },
  {
    name: 'a function that the host does not have',
    pageBody: {
      body: [
        textOf('{{ $fn.sumOff($form.lines) }}', 'a'),
        textOf('{{ $fn.now }}', 'b'),
        textOf('{{ $fn?.toString() }}', 'c'),
      ],
    },
    options: { functions: FUNCTIONS },
    issues: [
      issue(
        'UNKNOWN_FUNCTION',
        '/body/0/props/text',
        'Unknown function "sumOff" in the expression "$fn.sumOff($form.lines)" in prop "text" of widget "a". Functions of the host: "today", "sumOf", "format", "find". Did you mean "sumOf"?',
      ),
      issue(
        'UNKNOWN_FUNCTION',
        '/body/1/props/text',
        'Unknown function "now" in the expression "$fn.now" in prop "text" of widget "b". Functions of the host: "today", "sumOf", "format", "find".',
      ),
      issue(
        'UNKNOWN_FUNCTION',
        '/body/2/props/text',
        'Unknown function "toString" in the expression "$fn?.toString()" in prop "text" of widget "c". Functions of the host: "today", "sumOf", "format", "find".',
      ),
    ],
  },
  {
    name: 'a function, when the host has no functions',
    pageBody: { body: [textOf('{{ $fn.today() }}')] },
    options: { functions: {} },
    issues: [
      issue(
        'UNKNOWN_FUNCTION',
        '/body/0/props/text',
        'Unknown function "today" in the expression "$fn.today()" in prop "text" of a widget. The host has no functions.',
      ),
    ],
  },
  {
    name: 'a call with a wrong number of args',
    pageBody: {
      body: [
        textOf('{{ $fn.sumOf() }}', 'a'),
        textOf("{{ $fn.format($form.a, 'EUR', 3) }}", 'b'),
        textOf('{{ $fn.format() }}', 'c'),
        textOf('{{ $fn.sumOf() + $fn.sumOf() }}', 'd'),
      ],
    },
    options: { functions: FUNCTIONS },
    issues: [
      issue(
        'INVALID_VALUE',
        '/body/0/props/text',
        'Invalid call of the function "sumOf" in the expression "$fn.sumOf()" in prop "text" of widget "a": expected 1 arg, got no arg. Args of the function: lines.',
      ),
      issue(
        'INVALID_VALUE',
        '/body/1/props/text',
        'Invalid call of the function "format" in the expression "$fn.format($form.a, \'EUR\', 3)" in prop "text" of widget "b": expected 1 to 2 args, got 3 args. Args of the function: value, currency (optional).',
      ),
      issue(
        'INVALID_VALUE',
        '/body/2/props/text',
        'Invalid call of the function "format" in the expression "$fn.format()" in prop "text" of widget "c": expected 1 to 2 args, got no arg. Args of the function: value, currency (optional).',
      ),
      issue(
        'INVALID_VALUE',
        '/body/3/props/text',
        'Invalid call of the function "sumOf" in the expression "$fn.sumOf() + $fn.sumOf()" in prop "text" of widget "d": expected 1 arg, got no arg. Args of the function: lines.',
      ),
    ],
  },
  {
    name: 'a written arg that does not fit the schema of the arg',
    pageBody: {
      body: [
        textOf('{{ $fn.sumOf(1) }}', 'a'),
        textOf("{{ $fn.format(-1, 'GBP') }}", 'b'),
        textOf("{{ $fn.find({ id: 'a', other: [1] }) }}", 'c'),
        textOf('{{ $fn.find({}) }}', 'd'),
        textOf("{{ $fn.format('{{ a') }}", 'e'),
      ],
    },
    options: { functions: FUNCTIONS },
    issues: [
      issue(
        'INVALID_TYPE',
        '/body/0/props/text',
        'Invalid arg "lines" of the function "sumOf" in the expression "$fn.sumOf(1)" in prop "text" of widget "a": expected an array, got the number 1.',
      ),
      issue(
        'INVALID_VALUE',
        '/body/1/props/text',
        'Invalid arg "currency" of the function "format" in the expression "$fn.format(-1, \'GBP\')" in prop "text" of widget "b": expected one of "EUR", "USD", got the string "GBP".',
      ),
      issue(
        'INVALID_TYPE',
        '/body/2/props/text',
        'Invalid value at "/id" in arg "query" of the function "find" in the expression "$fn.find({ id: \'a\', other: [1] })" in prop "text" of widget "c": expected an integer, got the string "a".',
      ),
      issue(
        'MISSING_KEY',
        '/body/3/props/text',
        'Missing required key "id" on arg "query" of the function "find" in the expression "$fn.find({})" in prop "text" of widget "d".',
      ),
      issue(
        'INVALID_TYPE',
        '/body/4/props/text',
        'Invalid arg "value" of the function "format" in the expression "$fn.format(\'{{ a\')" in prop "text" of widget "e": expected a number, got the string "{{ a".',
      ),
    ],
  },
  {
    name: 'a `{{` in a text that a form does not evaluate',
    pageBody: {
      body: [
        textinput('name', {
          defaultValue: '{{ $form.a }}',
          validator: {
            type: 'string',
            minLength: 'at least {{ $form.size }}',
            messages: { required: '{{ $form.a }}' },
          },
        }),
        textinput('tags', { defaultValue: ['a', { b: 'x {{ 1 }}' }] }),
        {
          kind: 'display',
          type: 'menu',
          uid: 'menu',
          props: { items: [{ label: '{{ $form.a }}' }] },
        },
        custom({ uid: 'data', props: { a: { b: ['{{ 1 }}'] } } }),
      ],
    },
    issues: [
      issue(
        'INVALID_VALUE',
        '/body/0/defaultValue',
        'Invalid "defaultValue" of widget "name": expected a text with no "{{", got the string "{{ $form.a }}". A form does not evaluate a {{ }} in a default value, which is data.',
      ),
      issue(
        'INVALID_VALUE',
        '/body/0/validator/minLength',
        'Invalid text at "/minLength" in "validator" of widget "name": expected a text with no "{{", got the string "at least {{ $form.size }}". A form does not evaluate a {{ }} in a value of a validator, unless the value is exactly one {{ }}.',
      ),
      issue(
        'INVALID_VALUE',
        '/body/0/validator/messages/required',
        'Invalid text at "/messages/required" in "validator" of widget "name": expected a text with no "{{", got the string "{{ $form.a }}". A form does not evaluate a {{ }} below the first level of a validator. Write the first-level value as one {{ }}.',
      ),
      issue(
        'INVALID_VALUE',
        '/body/1/defaultValue/1/b',
        'Invalid text at "/1/b" in "defaultValue" of widget "tags": expected a text with no "{{", got the string "x {{ 1 }}". A form does not evaluate a {{ }} in a default value, which is data.',
      ),
      issue(
        'INVALID_VALUE',
        '/body/2/props/items/0/label',
        'Invalid text at "/0/label" in prop "items" of widget "menu": expected a text with no "{{", got the string "{{ $form.a }}". A form does not evaluate a {{ }} inside a list or an object of a prop. Write the whole prop as one {{ }}.',
      ),
      issue(
        'INVALID_VALUE',
        '/body/3/props/a/b/0',
        'Invalid text at "/b/0" in prop "a" of widget "data": expected a text with no "{{", got the string "{{ 1 }}". A form does not evaluate a {{ }} inside a list or an object of a prop. Write the whole prop as one {{ }}.',
      ),
    ],
  },
  {
    name: 'a `{{` in a translation',
    pageBody: {
      body: [
        textinput('name', {
          label: {
            key: 'a.{{ $form.b }}',
            default: 'D {{ $form.c }}',
            params: { name: 'Mr {{ $form.name }}', list: ['{{ 1 }}'] },
          },
        }),
        custom({
          uid: 'data',
          props: {
            // A form reads a prop with a text `key` as a translation.
            item: { key: 'k', title: '{{ $form.a }}' },
            // Inside a prop, only an object with no other key is a translation.
            deep: { a: { key: 'k', default: '{{ !$a }}' }, b: { key: 'k', other: '{{ 2 }}' } },
          },
        }),
      ],
    },
    issues: [
      issue(
        'INVALID_VALUE',
        '/body/0/label/key',
        'Invalid text at "/key" in "label" of widget "name": expected a text with no "{{", got the string "a.{{ $form.b }}". A form does not evaluate a {{ }} in a translation. Write an expression with no braces as a param, such as "$form.name".',
      ),
      issue(
        'INVALID_VALUE',
        '/body/0/label/default',
        'Invalid text at "/default" in "label" of widget "name": expected a text with no expression in {{ }}, got the string "D {{ $form.c }}". A form does not evaluate a {{ }} in a translation. Write an expression with no braces as a param, such as "$form.name".',
      ),
      issue(
        'INVALID_VALUE',
        '/body/0/label/params/name',
        'Invalid text at "/params/name" in "label" of widget "name": expected a text with no "{{", got the string "Mr {{ $form.name }}". A param of a translation is an expression when it starts with a scope root and has no braces, such as "$form.name".',
      ),
      issue(
        'INVALID_VALUE',
        '/body/0/label/params/list/0',
        'Invalid text at "/params/list/0" in "label" of widget "name": expected a text with no "{{", got the string "{{ 1 }}". A param of a translation is an expression when it starts with a scope root and has no braces, such as "$form.name".',
      ),
      issue(
        'INVALID_VALUE',
        '/body/1/props/item/title',
        'Invalid text at "/title" in prop "item" of widget "data": expected a text with no "{{", got the string "{{ $form.a }}". A form reads an object with a text "key" as a translation. It reads only "key", "default" and "params" of it, and it evaluates no {{ }} in it.',
      ),
      issue(
        'INVALID_VALUE',
        '/body/1/props/deep/a/default',
        'Invalid text at "/default" in the translation at "/a" in prop "deep" of widget "data": expected a text with no expression in {{ }}, got the string "{{ !$a }}". A form does not evaluate a {{ }} in a translation. Write an expression with no braces as a param, such as "$form.name".',
      ),
      issue(
        'INVALID_VALUE',
        '/body/1/props/deep/b/other',
        'Invalid text at "/b/other" in prop "deep" of widget "data": expected a text with no "{{", got the string "{{ 2 }}". A form does not evaluate a {{ }} inside a list or an object of a prop. Write the whole prop as one {{ }}.',
      ),
    ],
  },
  {
    name: 'an expression in the fallback text of a message of a validator',
    pageBody: {
      body: [
        textinput('name', {
          validator: {
            type: 'string',
            messages: {
              required: { key: 'needed', default: 'Write {{ $form.kind }}' },
              // An object with another key is data, with no fallback text.
              min: { key: 'short', default: 'At least {{min}}', other: 1 },
            },
          },
        }),
      ],
    },
    issues: [
      issue(
        'INVALID_VALUE',
        '/body/0/validator/messages/required/default',
        'Invalid text at "/messages/required/default" in "validator" of widget "name": expected a text with no expression in {{ }}, got the string "Write {{ $form.kind }}". A form does not evaluate a {{ }} below the first level of a validator. Write the first-level value as one {{ }}.',
      ),
      issue(
        'INVALID_VALUE',
        '/body/0/validator/messages/min/default',
        'Invalid text at "/messages/min/default" in "validator" of widget "name": expected a text with no "{{", got the string "At least {{min}}". A form does not evaluate a {{ }} below the first level of a validator. Write the first-level value as one {{ }}.',
      ),
    ],
  },
  {
    name: 'a param of a translation that is an expression with a fault',
    pageBody: {
      body: [
        textinput('name', {
          label: {
            key: 'hello',
            params: { name: '$form.', count: '$forms.count', other: '$item.a' },
          },
        }),
        custom({ uid: 'data', props: { a: { title: { key: 'a', params: { n: '$form.' } } } } }),
      ],
    },
    options: { scopeRoots: [] },
    issues: [
      issue(
        'INVALID_EXPRESSION',
        '/body/0/label/params/name',
        'Invalid expression "$form." in the param "name" of "label" of widget "name": The expression does not parse: Unexpected token at 1:6.',
      ),
      issue(
        'ROOT_NOT_ALLOWED',
        '/body/0/label/params/count',
        'The expression "$forms.count" in the param "count" of "label" of widget "name" reads "$forms", and a page body cannot read it. A page body reads $form, $errors, $formIsInvalid, $fn and $log. Did you mean "$form"?',
      ),
      issue(
        'ROOT_NOT_ALLOWED',
        '/body/0/label/params/other',
        'The expression "$item.a" in the param "other" of "label" of widget "name" reads "$item", and only a widget in the row template of a repeater reads it.',
      ),
      issue(
        'INVALID_EXPRESSION',
        '/body/1/props/a/title/params/n',
        'Invalid expression "$form." in the param "n" of the translation at "/title" in prop "a" of widget "data": The expression does not parse: Unexpected token at 1:6.',
      ),
    ],
  },
  {
    name: 'a validator with a fault in an expression',
    pageBody: {
      states: { a: 'true' },
      body: [
        textinput('name', {
          validator: '{{ $fn. }}',
          'validator.a': { type: '{{ kind }}', min: '{{ $form. }}' },
        }),
      ],
    },
    issues: [
      issue(
        'INVALID_EXPRESSION',
        '/body/0/validator',
        'Invalid expression "$fn." in "validator" of widget "name": The expression does not parse: Unexpected token at 1:4.',
      ),
      issue(
        'ROOT_NOT_ALLOWED',
        '/body/0/validator.a/type',
        'The expression "kind" in the value "type" of "validator.a" of widget "name" reads the name "kind", which does not exist. An expression reads scope roots, such as $form, and the parameters of its arrow functions. For a value that no root gives, ask the host for a function of $fn.',
      ),
      issue(
        'INVALID_EXPRESSION',
        '/body/0/validator.a/min',
        'Invalid expression "$form." in the value "min" of "validator.a" of widget "name": The expression does not parse: Unexpected token at 1:6.',
      ),
    ],
  },
  {
    name: 'a state that a form refuses in the parentheses that it adds',
    pageBody: {
      states: { long: stateOfLength(399), note: '$form.n > 1 // more than one' },
      body: [],
    },
    issues: [
      issue(
        'INVALID_EXPRESSION',
        '/states/long',
        `Invalid expression "$form.a === '${'x'.repeat(27)}..." in state "long" of the page body: ${IN_PARENTHESES} The expression has 401 characters. The limit is 400.`,
      ),
      issue(
        'INVALID_EXPRESSION',
        '/states/note',
        `Invalid expression "$form.n > 1 // more than one" in state "note" of the page body: ${IN_PARENTHESES} The expression does not parse: Unclosed ( at 1:31.`,
      ),
    ],
  },
  {
    name: 'a child state whose text a form refuses after it joins the states above it',
    pageBody: {
      states: {
        deep: `${'!'.repeat(28)}$form.flag`,
        'deep:child': '$form.flag',
        long: stateOfLength(200),
        'long:child': stateOfLength(200),
        'long:short': '$form.b',
        'long:tail': stateOfLength(200),
      },
      body: [],
    },
    issues: [
      issue(
        'INVALID_EXPRESSION',
        '/states/deep:child',
        `Invalid expression "$form.flag" in state "deep:child" of the page body: ${JOINED} The expression has an AST depth of 31. The limit is 30.`,
      ),
      issue(
        'INVALID_EXPRESSION',
        '/states/long:child',
        `Invalid expression "$form.a === '${'x'.repeat(27)}..." in state "long:child" of the page body: ${JOINED} The expression has 408 characters. The limit is 400.`,
      ),
      issue(
        'INVALID_EXPRESSION',
        '/states/long:tail',
        `Invalid expression "$form.a === '${'x'.repeat(27)}..." in state "long:tail" of the page body: ${JOINED} The expression has 408 characters. The limit is 400.`,
      ),
    ],
  },
  {
    name: 'a chain of child states: one issue, at the first state that a form refuses',
    pageBody: {
      states: {
        a: stateOfLength(390),
        'a:b': stateOfLength(390),
        'a:b:c': stateOfLength(390),
        'a:b:c:d': '$form.d === 1',
      },
      body: [],
    },
    issues: [
      issue(
        'INVALID_EXPRESSION',
        '/states/a:b',
        `Invalid expression "$form.a === '${'x'.repeat(27)}..." in state "a:b" of the page body: ${JOINED} The expression has 788 characters. The limit is 400.`,
      ),
    ],
  },
  {
    name: 'a child state below a state that is an expression only in the parentheses of a form',
    pageBody: {
      states: {
        split: '$form.a) || ($form.b',
        'split:child': `${'!'.repeat(28)}$form.flag`,
        'split:child:last': '$form.c === 1',
      },
      body: [],
    },
    issues: [
      issue(
        'INVALID_EXPRESSION',
        '/states/split',
        'Invalid expression "$form.a) || ($form.b" in state "split" of the page body: The expression does not parse: Unexpected token at 1:8.',
      ),
      issue(
        'INVALID_EXPRESSION',
        '/states/split:child',
        `Invalid expression "${'!'.repeat(28)}$form.flag" in state "split:child" of the page body: ${JOINED} The expression has an AST depth of 32. The limit is 30.`,
      ),
    ],
  },
  {
    name: 'a child state that the page body writes before the state above it',
    pageBody: {
      states: { 'deep:child': '$form.flag', deep: `${'!'.repeat(28)}$form.flag` },
      body: [],
    },
    issues: [
      issue(
        'INVALID_EXPRESSION',
        '/states/deep:child',
        `Invalid expression "$form.flag" in state "deep:child" of the page body: ${JOINED} The expression has an AST depth of 31. The limit is 30.`,
      ),
    ],
  },
  {
    name: 'a child state below a state that has only an issue about its result',
    pageBody: {
      states: { sum: '$form.a + 1', 'sum:child': stateOfLength(390) },
      body: [],
    },
    issues: [
      issue(
        'INVALID_EXPRESSION',
        '/states/sum',
        `Invalid expression "$form.a + 1" in state "sum" of the page body: the result is never true or false, and only the result true counts. Compare a value, such as $form.name !== ''.`,
      ),
      issue(
        'INVALID_EXPRESSION',
        '/states/sum:child',
        `Invalid expression "$form.a === '${'x'.repeat(27)}..." in state "sum:child" of the page body: ${JOINED} The expression has 409 characters. The limit is 400.`,
      ),
    ],
  },
];

const wrongPageBodies: WrongPageBody[] = [
  ...wrongTypes,
  ...wrongProps,
  ...wrongDefaultValues,
  ...wrongChildren,
  ...wrongImages,
  ...wrongNames,
  ...wrongStates,
  ...wrongEvents,
  ...wrongPaths,
  ...wrongValidators,
  ...wrongExpressions,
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

  it.each<[string, unknown]>([
    ['checkbox', false],
    ['rating', 1],
    ['code', ''],
    ['tags', []],
    ['tags', ['a', 'a']],
    ['period', { start: '09:00', end: '' }],
    ['file', null],
    ['file', { size: 1 }],
    ['free', null],
    ['free', { a: [1] }],
  ])('accepts a first value that fits the shape of the type %s: %j', (type, defaultValue) => {
    const { issues } = validate(
      { body: [inputWith(type, defaultValue)] },
      { catalog: VALUE_CATALOG },
    );

    expect(issues).toEqual([]);
  });

  it('accepts an input with no first value for a shape that needs a value', () => {
    const body = [{ kind: 'input', type: 'period', path: 'value' }];

    expect(validate({ body }, { catalog: VALUE_CATALOG }).issues).toEqual([]);
  });

  it.each([
    ['grid', [0, 1, 50]],
    ['split', [0, 2]],
    ['card', [0, 1, 3]],
    ['columns', [0, 3, 50]],
    ['gallery', [0, 2, 3, 4]],
    ['note', [0, 1]],
  ])('accepts a layout of the type %s with each of %j children', (type, childCounts) => {
    for (const childCount of childCounts) {
      const { issues } = validate(
        { body: [layoutWith(type, childCount)] },
        { catalog: VALUE_CATALOG },
      );
      expect(issues).toEqual([]);
    }
  });

  it('checks no address of an image when the host gave no list of origins', () => {
    const body = [image('https://evil.example.com/x.png'), avatars({ photos: { a: 'blob:x' } })];

    expect(validate({ body }, { catalog: IMAGE_CATALOG }).issues).toEqual([]);
  });

  it('accepts the address of an image from a listed origin, from the page and from its data', () => {
    const addresses = [
      'https://cdn.example.com/x.png',
      'http://localhost:4200/x.png',
      '/x.png',
      'data:image/png;base64,AAAA',
      '{{ $form.photo }}',
      'https://{{ $form.host }}/x.png',
      'https://cdn.example.com{{ $form.path }}',
      'https://cdn.example.com/{{ $form.name }}.png',
    ];
    const body = addresses.map((address, index) => ({ ...image(address), uid: `image${index}` }));
    const options = { catalog: IMAGE_CATALOG, imageOrigins: IMAGE_ORIGINS };

    expect(validate({ body }, options).issues).toEqual([]);
  });

  it('does not read a text as the address of an image when only another branch marks it', () => {
    const body = [avatars({ picture: { kind: 'icon', icon: 'mdi:home' } })];
    const options = { catalog: IMAGE_CATALOG, imageOrigins: [] };

    expect(validate({ body }, options).issues).toEqual([]);
  });

  it('gives only the issue about the shape for a value that fits no branch with an image', () => {
    const body = [avatars({ picture: { icon: 'blob:x', size: 1 } })];
    const options = { catalog: IMAGE_CATALOG, imageOrigins: [] };

    const { issues } = validate({ body }, options);

    expect(issues.map((found) => `${found.code} ${found.path}`)).toEqual([
      'INVALID_VALUE /body/0/props/picture',
    ]);
  });

  it('checks no address of a link, because a browser loads it only after a click', () => {
    const catalog: AppCatalog = {
      ...IMAGE_CATALOG,
      link: {
        kind: 'action',
        events: ['click'],
        props: { href: { type: 'string', format: 'link-url' } },
      },
    };
    const link = { kind: 'action', type: 'link', props: { href: 'https://a.example.com/' } };

    expect(validate({ body: [link] }, { catalog, imageOrigins: [] })).toMatchObject({
      ok: true,
      issues: [],
    });
  });

  it('finds an image behind each named shape that reads it, also beside another name', () => {
    const photo: AppPropShape = { $ref: '#/$defs/photo' };
    const catalog: AppCatalog = {
      album: {
        kind: 'display',
        events: [],
        props: {
          card: { $ref: '#/$defs/card' },
          row: { $ref: '#/$defs/row' },
          page: { properties: { label: { $ref: '#/$defs/label' }, photo } },
        },
        $defs: {
          photo: { type: 'string', format: 'image-url' },
          label: { type: 'string' },
          card: { properties: { photo } },
          row: { properties: { photo } },
        },
      },
    };
    const value = { photo: 'blob:x' };
    const props = { card: value, row: value, page: value };

    const { issues } = validate(
      { body: [{ kind: 'display', type: 'album', props }] },
      { catalog, imageOrigins: [] },
    );

    expect(issues.map((found) => `${found.code} ${found.path}`)).toEqual([
      'ORIGIN_NOT_ALLOWED /body/0/props/card/photo',
      'ORIGIN_NOT_ALLOWED /body/0/props/row/photo',
      'ORIGIN_NOT_ALLOWED /body/0/props/page/photo',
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

  it.each([
    ['a regular expression', '^[A-Z]{2}\\d+$'],
    // The flag `u` refuses the escaped hyphen, and the validators use no flag.
    ['a regular expression that is wrong only with the flag "u"', '^\\d{2}\\-\\d{2}$'],
    ['one template, which the form computes', '{{ $form.expression }}'],
    ['null, which is no rule', null],
  ])('accepts %s for a rule that is a regular expression', (_name, pattern) => {
    const pageBody = { body: [textinput('code', { validator: { type: 'string', pattern } })] };
    const validators = { string: { rules: ['pattern'], regularExpressions: ['pattern'] } };

    expect(validate(pageBody, { validators }).issues).toEqual([]);
  });

  it('compiles no rule when the host names no rule that is a regular expression', () => {
    const pageBody = {
      body: [textinput('code', { validator: { type: 'string', pattern: '[a-' } })],
    };

    for (const validators of [undefined, { string: {} }, { string: { rules: ['pattern'] } }]) {
      expect(validate(pageBody, { validators }).issues).toEqual([]);
    }
  });

  it('gives one issue for a regular expression with braces that are no template', () => {
    const validator = { type: 'string', pattern: '[a-{{ $form.a }}' };
    const validators = { string: { regularExpressions: ['pattern'] } };

    const { issues } = validate({ body: [textinput('code', { validator })] }, { validators });

    expect(issues.map((found) => `${found.code} ${found.path}`)).toEqual([
      'INVALID_VALUE /body/0/validator/pattern',
    ]);
    expect(issues[0].message).toContain('{{');
  });

  it('writes a wrong regular expression only one time, and cuts a long one', () => {
    const pattern = `(MARKER: ${'x'.repeat(1000)}`;
    const validators = { string: { regularExpressions: ['pattern'] } };

    const { issues } = validate(
      { body: [textinput('code', { validator: { type: 'string', pattern } })] },
      { validators },
    );

    expect(issues).toHaveLength(1);
    expect(issues[0].message.match(/MARKER/g)).toHaveLength(1);
    expect(issues[0].message.endsWith(` The reason: ${reasonOfEngine(pattern)}.`)).toBe(true);
    expect(issues[0].message.length).toBeLessThan(300);
  });

  it.each([
    ['Chrome', 'Invalid regular expression: /a{2,1}/: numbers out of order in {} quantifier'],
    ['Firefox', 'numbers out of order in {} quantifier.'],
    ['Safari', 'Invalid regular expression: numbers out of order in {} quantifier'],
  ])('writes only the reason of the message of %s', (_browser, message) => {
    const pageBody = {
      body: [textinput('code', { validator: { type: 'string', pattern: 'a{2,1}' } })],
    };
    const validators = { string: { regularExpressions: ['pattern'] } };
    vi.stubGlobal('RegExp', function throwAsTheBrowser() {
      throw new SyntaxError(message);
    });
    const { issues } = validate(pageBody, { validators });
    vi.unstubAllGlobals();

    expect(issues.map((found) => found.message)).toEqual([
      expect.stringMatching(/ The reason: numbers out of order in \{\} quantifier\.$/),
    ]);
  });

  it('does not read the type of a validator as a regular expression', () => {
    const pageBody = { body: [textinput('code', { validator: { type: '(own' } })] };
    const validators = { '(own': { regularExpressions: ['type'] } };

    expect(validate(pageBody, { validators }).issues).toEqual([]);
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

  it.each([
    [
      'a value that is no object',
      ['today'],
      ['- at "": Invalid option "functions": expected an object, got an array of 1 item.'],
    ],
    [
      'a function that is no object',
      { today: 1 },
      ['- at "/today": Invalid function "today": expected an object, got the number 1.'],
    ],
    [
      'a function with an unknown key',
      { today: { arg: [] } },
      [
        '- at "/today/arg": Unknown key "arg" on a function. Allowed keys: args, description. Did you mean "args"?',
      ],
    ],
    [
      'args that are no list',
      { today: { args: {} } },
      [
        '- at "/today/args": Invalid value of "args" on a function: expected an array, got an object.',
      ],
    ],
    [
      'an arg with a wrong form',
      {
        format: {
          args: [
            1,
            { name: 1 },
            { name: 'a', schema: 1 },
            { name: 'a', schema: {}, optional: 'yes' },
            { name: 'b', schema: {}, other: 1 },
          ],
        },
      },
      [
        '- at "/format/args/0": Invalid arg at index 0: expected an object, got the number 1.',
        '- at "/format/args/1/name": Invalid value of "name" on an arg: expected a string, got the number 1.',
        '- at "/format/args/1/schema": Missing required key "schema" on an arg.',
        '- at "/format/args/2/schema": Invalid value of "schema" on an arg: expected a JSON Schema object, got the number 1.',
        '- at "/format/args/3/optional": Invalid value of "optional" on an arg: expected a boolean, got the string "yes".',
        '- at "/format/args/4/other": Unknown key "other" on an arg. Allowed keys: name, schema, optional.',
      ],
    ],
    [
      'an arg that is not optional after an optional arg',
      {
        format: {
          args: [
            { name: 'a', schema: {}, optional: true },
            { name: 'b', schema: {}, optional: false },
            { name: 'c', schema: {}, optional: true },
            { name: 'd', schema: {} },
          ],
        },
      },
      [
        '- at "/format/args/1": Invalid arg at index 1: expected an optional arg, because an arg before it is optional, got an arg that is not optional. A call cannot leave out an arg that stands before another arg.',
        '- at "/format/args/3": Invalid arg at index 3: expected an optional arg, because an arg before it is optional, got an arg that is not optional. A call cannot leave out an arg that stands before another arg.',
      ],
    ],
    [
      'one arg that is not optional after an optional arg',
      {
        format: {
          args: [
            { name: 'a', schema: {}, optional: true },
            { name: 'b', schema: {} },
          ],
        },
      },
      [
        '- at "/format/args/1": Invalid arg at index 1: expected an optional arg, because an arg before it is optional, got an arg that is not optional. A call cannot leave out an arg that stands before another arg.',
      ],
    ],
    [
      'a description that is no text',
      { today: { description: ['The day'] } },
      [
        '- at "/today/description": Invalid value of "description" on a function: expected a string, got an array of 1 item.',
      ],
    ],
  ])('throws for `functions` with %s', (_name, functions, faults) => {
    const options = { functions } as unknown as Options;

    let thrown: unknown;
    try {
      validate({ body: [] }, options);
    } catch (error) {
      thrown = error;
    }

    expect(thrown).toBeInstanceOf(TypeError);
    const lines = (thrown as TypeError).message.split('\n');
    expect(lines).toEqual(['Invalid option "functions" of validatePageBody.', ...faults]);
  });

  it.each([
    [
      'a value that is no list',
      'meta',
      ['- at "": Invalid option "scopeRoots": expected an array, got the string "meta".'],
    ],
    [
      'a name that is no text',
      ['meta', 1],
      ['- at "/1": Invalid scope root at index 1: expected a string, got the number 1.'],
    ],
    [
      'a name that an expression cannot read',
      ['meta', '$meta', 'my root', ''],
      [
        '- at "/1": Invalid scope root at index 1: expected a name with no "$", such as "meta", got the string "$meta". Write "meta".',
        '- at "/2": Invalid scope root at index 2: expected a name with no "$", such as "meta", got the string "my root".',
        '- at "/3": Invalid scope root at index 3: expected a name with no "$", such as "meta", got the string "".',
      ],
    ],
    [
      'one name that starts with "$"',
      ['$meta'],
      [
        '- at "/0": Invalid scope root at index 0: expected a name with no "$", such as "meta", got the string "$meta". Write "meta".',
      ],
    ],
    [
      'names that each form has',
      ['form', 'meta', 'index'],
      [
        '- at "/0": Invalid scope root at index 0: expected a name that the host adds to the form, got the string "form". Each form already has $form, so leave this name out of the list.',
        '- at "/2": Invalid scope root at index 2: expected a name that the host adds to the form, got the string "index". Each form already has $index, so leave this name out of the list.',
      ],
    ],
    [
      'names that each form has, with a "$"',
      ['$item', '$$form'],
      [
        '- at "/0": Invalid scope root at index 0: expected a name that the host adds to the form, got the string "$item". Each form already has $item, so leave this name out of the list.',
        '- at "/1": Invalid scope root at index 1: expected a name that the host adds to the form, got the string "$$form". Each form already has $form, so leave this name out of the list.',
      ],
    ],
  ])('throws for `scopeRoots` with %s', (_name, scopeRoots, faults) => {
    const options = { scopeRoots } as unknown as Options;

    let thrown: unknown;
    try {
      validate({ body: [] }, options);
    } catch (error) {
      thrown = error;
    }

    expect(thrown).toBeInstanceOf(TypeError);
    const lines = (thrown as TypeError).message.split('\n');
    expect(lines).toEqual(['Invalid option "scopeRoots" of validatePageBody.', ...faults]);
  });

  it.each(['form', 'errors', 'formIsInvalid', 'fn', 'log', 'item', 'index'])(
    'throws for the scope root "%s", which each form has',
    (name) => {
      expect(() => validate({ body: [] }, { scopeRoots: [name] })).toThrow(TypeError);
    },
  );

  it('accepts a list of scope roots that names one root two times', () => {
    const pageBody = { body: [textOf('{{ $meta.user }}')] };

    expect(validate(pageBody, { scopeRoots: ['meta', 'meta'] }).issues).toEqual([]);
  });

  it.each([
    [
      'a value that is no list',
      'https://cdn.example.com',
      [
        '- at "": Invalid option "imageOrigins": expected an array, got the string "https://cdn.example.com".',
      ],
    ],
    [
      'an origin that is no text',
      ['https://cdn.example.com', null],
      ['- at "/1": Invalid image origin at index 1: expected a string, got null.'],
    ],
    [
      'origins in another form, with the right form',
      ['https://cdn.example.com/', 'https://cdn.example.com:443', 'HTTPS://CDN.example.com/a'],
      [
        '- at "/0": Invalid image origin at index 0: %s "https://cdn.example.com/". Write "https://cdn.example.com".',
        '- at "/1": Invalid image origin at index 1: %s "https://cdn.example.com:443". Write "https://cdn.example.com".',
        '- at "/2": Invalid image origin at index 2: %s "HTTPS://CDN.example.com/a". Write "https://cdn.example.com".',
      ],
    ],
    [
      'texts that are no origin',
      ['cdn.example.com', 'data:', "'self'", ''],
      [
        '- at "/0": Invalid image origin at index 0: %s "cdn.example.com". Write "https://cdn.example.com", or "http://cdn.example.com" for a server with no TLS.',
        '- at "/1": Invalid image origin at index 1: %s "data:".',
        '- at "/2": Invalid image origin at index 2: %s "\'self\'".',
        '- at "/3": Invalid image origin at index 3: %s "".',
      ],
    ],
    [
      'servers with no scheme and a port, and two origins in one text',
      ['localhost:4200', '//cdn.example.com:80', 'https://a.example.com,https://b.example.com'],
      [
        '- at "/0": Invalid image origin at index 0: %s "localhost:4200". Write "https://localhost:4200", or "http://localhost:4200" for a server with no TLS.',
        '- at "/1": Invalid image origin at index 1: %s "//cdn.example.com:80". Write "https://cdn.example.com:80", or "http://cdn.example.com" for a server with no TLS.',
        '- at "/2": Invalid image origin at index 2: %s "https://a.example.com,https://b.example....".',
      ],
    ],
    [
      'a wildcard',
      ['*', 'https://*.example.com'],
      [
        '- at "/0": Invalid image origin at index 0: %s "*". The list has no wildcard. Write each origin.',
        '- at "/1": Invalid image origin at index 1: %s "https://*.example.com". The list has no wildcard. Write each origin.',
      ],
    ],
  ])('throws for `imageOrigins` with %s', (_name, imageOrigins, faults) => {
    const options = { imageOrigins } as unknown as Options;

    let thrown: unknown;
    try {
      validate({ body: [] }, options);
    } catch (error) {
      thrown = error;
    }

    expect(thrown).toBeInstanceOf(TypeError);
    const lines = (thrown as TypeError).message.split('\n');
    expect(lines).toEqual([
      'Invalid option "imageOrigins" of validatePageBody.',
      ...faults.map((fault) => {
        return fault.replace(
          '%s',
          'expected an origin such as "https://cdn.example.com", got the string',
        );
      }),
    ]);
  });

  it('accepts a list of image origins that names one origin two times', () => {
    const imageOrigins = ['https://cdn.example.com', 'https://cdn.example.com'];
    const pageBody = { body: [image('https://cdn.example.com/x.png')] };

    expect(validate(pageBody, { catalog: IMAGE_CATALOG, imageOrigins }).issues).toEqual([]);
  });

  it('uses another list of image origins for the next call with one catalog', () => {
    const pageBody = { body: [image('https://cdn.example.com/x.png')] };
    const countWith = (imageOrigins?: string[]) => {
      return validate(pageBody, { catalog: IMAGE_CATALOG, imageOrigins }).issues.length;
    };

    expect(countWith([])).toBe(1);
    expect(countWith(['https://cdn.example.com'])).toBe(0);
    expect(countWith()).toBe(0);
  });

  it('does not change the functions and the scope roots of the caller', () => {
    const functions = structuredClone(FUNCTIONS);
    const scopeRoots = ['meta'];

    validate({ body: [textOf('{{ $fn.sumOf(1) }} {{ $meta.a }}')] }, { functions, scopeRoots });

    expect(functions).toEqual(FUNCTIONS);
    expect(scopeRoots).toEqual(['meta']);
  });

  it('accepts options that are an object of a class', () => {
    class PageRules {
      catalog = CATALOG;
      allowedWidgets = ['heading'];
    }

    expect(validatePageBody({ body: [heading()] }, new PageRules()).issues).toEqual([]);
  });
});

describe('validatePageBody, for expressions that the rules allow', () => {
  it('accepts each form of an expression', () => {
    const pageBody = {
      states: {
        business: "$form.type === 'business'",
        large: '$form.lines.length > 10 && !$formIsInvalid',
        always: 'true',
        // A read, a call and a condition with two results can each give a boolean.
        flag: '$form.flag',
        call: '$fn.today()',
        either: '$form.a ? true : $form.b',
      },
      body: [
        textinput('name', {
          label: 'Name of {{ $form.kind }} ({{ $meta.user.name }})',
          'label.business': {
            key: 'company',
            default: 'Company',
            params: { count: '$form.lines.length', fixed: '3 items', size: 3, user: '$meta.user' },
          },
          include: { when: '$form.kind !== undefined' },
          exclude: { when: "$errors['name'] === undefined" },
          disabled: { when: '$formIsInvalid' },
          'readonly.business': { when: '!$form.editable' },
          validator: '{{ $fn.today() }}',
          'validator.business': {
            type: '{{ $form.kind }}',
            required: true,
            min: '{{ $form.min }}',
            message: 'A plain text',
          },
          props: { placeholder: '{{ $form.hint }}', maxLength: '{{ $form.max }}' },
          defaultValue: { a: ['plain'] },
        }),
        textOf(
          "Total: {{ $fn.format($fn.sumOf($form.lines), 'EUR') }} for {{ $form.lines.filter((line) => line.qty > 0).map((line, index) => line.name + index).join(', ') }}",
        ),
        textOf(
          '{{ $fn.format(-1.5) }} {{ $fn.find({ id: 1 }) }} {{ $fn.find($form.query) }} {{ $fn.sumOf([1, 2]) }} {{ $log("a", $form) }}',
        ),
        custom({
          props: {
            data: {
              title: { key: 'a', params: { n: '$form.n' } },
              list: [{ key: 'b' }],
              plain: 'text',
              other: { key: 1, name: 'x' },
            },
          },
        }),
      ],
    };

    const { issues } = validate(pageBody, { scopeRoots: ['meta'], functions: FUNCTIONS });

    expect(issues).toEqual([]);
  });

  it('accepts the value `undefined` in each expression', () => {
    const pageBody = {
      states: { open: '$form.kind ? $form.open === undefined : false' },
      body: [
        textinput('name', {
          label: "Name {{ $form.vip ? undefined : 'x' }}",
          include: { when: '$form.a ? undefined : true' },
          validator: { type: 'string', min: '{{ $form.a ? ($form.b ? undefined : 1) : 2 }}' },
          props: { placeholder: '{{ $form.hint === undefined ? undefined : $form.hint }}' },
        }),
      ],
    };

    expect(validate(pageBody, { scopeRoots: [] }).issues).toEqual([]);
  });

  it('accepts a `{{ }}` in the fallback text of a translation when it holds no name with `$`', () => {
    const translation = {
      key: 'greeting',
      default: 'Hello {{name}}, {{ count, number }} of $all: {{ US$ }} {{',
      params: { name: '$form.name' },
    };
    const pageBody = {
      body: [
        textinput('name', {
          label: translation,
          validator: { type: 'string', messages: { required: translation } },
        }),
        custom({ props: { title: translation, list: [{ text: translation }] } }),
      ],
    };

    expect(validate(pageBody).issues).toEqual([]);
  });

  it('accepts a rule in a row that a form takes with the index of the row', () => {
    const row = [
      textinput('lines.items.name', {
        include: { when: comparisons('lines.items', 10) },
        // The path of another repeater is no row of this widget.
        disabled: { when: comparisons('other.items', 11) },
      }),
    ];
    const when = comparisons('lines.items', 11);
    const pageBody = { body: [repeater('lines', row), textinput('name', { include: { when } })] };

    expect(validate(pageBody).issues).toEqual([]);
  });

  it('accepts a param of a translation that gives no boolean, and one with braces in a text', () => {
    const params = { sum: '$form.a + 1', open: "$form.a + '{{'" };
    const pageBody = { body: [textinput('name', { label: { key: 'line', params } })] };

    expect(validate(pageBody).issues).toEqual([]);
  });

  it('reads only the key `params` of a translation as its params', () => {
    const title = { key: 'a', extra: { n: '$form.' }, other: null, list: ['$form.'] };
    const pageBody = { body: [custom({ props: { title } })] };

    expect(validate(pageBody).issues).toEqual([]);
  });

  it('reads a prop with the name `when` as a prop, not as a condition', () => {
    const catalog: AppCatalog = {
      note: { kind: 'display', events: [], props: { when: { type: 'string' } } },
    };
    const pageBody = { body: [{ kind: 'display', type: 'note', props: { when: 'abc' } }] };

    expect(validate(pageBody, { catalog }).issues).toEqual([]);
  });

  it('accepts a state of 398 characters, the longest one that a form takes in parentheses', () => {
    expect(validate({ states: { long: stateOfLength(398) }, body: [] }).issues).toEqual([]);
  });

  it('accepts child states whose joined text is below the limits of one expression', () => {
    const states = {
      register: '$form.mode === 1',
      'register:adult': '$form.age >= 18',
      'register:adult:tall': '!$form.short',
    };

    expect(validate({ states, body: [] }).issues).toEqual([]);
  });

  it('checks a child state alone when no state has the name above it', () => {
    const states = { 'other:child': stateOfLength(398), 'a:b:c': '$form.c === 1' };

    expect(validate({ states, body: [] }).issues).toEqual([]);
  });

  it('gives no second issue for a state below a state that a form refuses', () => {
    const states = {
      parent: '$form.',
      'parent:child': stateOfLength(398),
      'parent:child:last': '$form.b === 1',
      // A form leaves out a state with an empty text, so the state below it stands alone.
      empty: '',
      'empty:child': stateOfLength(398),
    };

    const { issues } = validate({ states, body: [] });

    expect(issues.map((found) => found.path)).toEqual(['/states/parent', '/states/empty']);
  });

  it('gives one issue for an expression that a form cannot compile, also with a wrong name', () => {
    const pageBody = {
      states: { note: '// only a note', empty: '() // note', name: 'name + ()' },
      body: [textOf('{{ name + () }}'), textinput('a', { include: { when: "'a' + ()" } })],
    };

    const { issues } = validate(pageBody);

    expect(issues.map((found) => `${found.code} ${found.path}`)).toEqual([
      'INVALID_EXPRESSION /states/note',
      'INVALID_EXPRESSION /states/empty',
      'INVALID_EXPRESSION /states/name',
      'INVALID_EXPRESSION /body/0/props/text',
      'INVALID_EXPRESSION /body/1/include/when',
    ]);
  });

  it('checks no state below a state whose text a form refuses in its parentheses', () => {
    // A form accepts the joined text of `a:b`, which is `(') && (')`, and refuses `a:b:c`.
    const states = { a: "'", 'a:b': "'", 'a:b:c': `${'!'.repeat(28)}$form.flag` };

    const { issues } = validate({ states, body: [] });

    expect(issues.map((found) => found.path)).toEqual(['/states/a', '/states/a:b']);
  });

  it.each([
    ['is a list', { title: { key: 'a', default: ['{{ name }}'] } }, 'title/default/0'],
    ['has no `}}`', { title: { key: 'a', default: 'Hello {{ $form.name' } }, 'title/default'],
    // Inside a prop, an object whose `params` is a text is no translation.
    [
      'stands in an object that is no translation',
      { data: [{ key: 'a', params: 'b', default: '{{ name }}' }] },
      'data/0/default',
    ],
  ])('gives an issue for a `{{` in a `default` that %s', (_name, props, path) => {
    const { issues } = validate({ body: [custom({ props })] });

    expect(issues.map((found) => `${found.code} ${found.path}`)).toEqual([
      `INVALID_VALUE /body/0/props/${path}`,
    ]);
  });

  it('gives an issue for params of a translation that are a text', () => {
    const pageBody = {
      body: [custom({ props: { title: { key: 'a', params: '{{ $form.a }}' } } })],
    };

    const { issues } = validate(pageBody);

    expect(issues.map((found) => `${found.code} ${found.path}`)).toEqual([
      'INVALID_VALUE /body/0/props/title/params',
    ]);
  });

  it('gives an issue for braces in a value of a validator when the host gives its types', () => {
    const validator = { type: 'string', minLength: 'x {{ $form.a }}' };
    const pageBody = { body: [textinput('name', { validator })] };

    const { issues } = validate(pageBody, { validators: VALIDATORS });

    expect(issues.map((found) => `${found.code} ${found.path}`)).toEqual([
      'INVALID_VALUE /body/0/validator/minLength',
    ]);
  });

  it('gives an issue for braces in the type of a validator when the host gives no types', () => {
    const pageBody = { body: [textinput('name', { validator: { type: 'string{{' } })] };

    const { issues } = validate(pageBody);

    expect(issues.map((found) => `${found.code} ${found.path}`)).toEqual([
      'INVALID_VALUE /body/0/validator/type',
    ]);
  });

  it('checks each prop of a repeater except its row template, and a prop `template` of another type', () => {
    const catalog: AppCatalog = {
      ...CATALOG,
      note: { kind: 'display', events: [], props: { template: { type: 'string' } } },
    };
    const pageBody = {
      body: [
        { ...repeater('lines', []), props: { template: grid([]), addLabel: '{{ $form. }}' } },
        { kind: 'display', type: 'note', props: { template: '{{ $form. }}' } },
      ],
    };

    const { issues } = validate(pageBody, { catalog });

    expect(issues.map((found) => `${found.code} ${found.path}`)).toEqual([
      'INVALID_EXPRESSION /body/0/props/addLabel',
      'INVALID_EXPRESSION /body/1/props/template',
    ]);
  });

  it('gives one issue for two equal expressions in one text', () => {
    const text = '{{ $app.user }} and {{$app.user}}, {{ $app.name }} {{ }} {{ }}';
    const pageBody = { body: [textOf(text)] };

    const { issues } = validate(pageBody, { scopeRoots: ['meta'] });

    expect(issues.map((found) => found.message.split(' in prop ')[0])).toEqual([
      'The expression "$app.user"',
      'The expression "$app.name"',
      'Invalid expression',
      'Invalid expression',
    ]);
  });

  it('leaves out an equal expression of a text only for its first 100 expressions', () => {
    const expressions = Array.from({ length: 101 }, (_unused, index) => `{{ $app.a${index} }}`);
    const text = [...expressions, expressions[99], expressions[100]].join(' ');

    const { issues } = validate({ body: [textOf(text)] }, { scopeRoots: ['meta'] });

    expect(issues.at(-1)?.message).toContain('The validator found 102 issues');
  });

  it.each([
    "{{ '}}' }}",
    '{{ "}}" }}',
    '{{ `}}` }}',
    '{{ {a: $form.a}}}',
    '{{ $fn.join({a: $form.a}}) }}',
  ])('says that the `}}` inside %s ends the template', (text) => {
    const { issues } = validate({ body: [textOf(text)] });

    expect(issues.map((found) => found.code)).toEqual(['INVALID_EXPRESSION']);
    expect(issues[0].message).toContain(' A {{ }} ends at the first "}}".');
  });

  it('gives no hint with a row name for a widget outside a row template', () => {
    const row = [textOf('{{ item.name }} {{ index }}')];
    const pageBody = { body: [textOf('{{ item.name }} {{ index }}'), repeater('lines', row)] };

    const hintsOf = (options?: Options) => {
      return validate(pageBody, options).issues.map((found) => found.message.split('. ').at(-1));
    };

    const hints = [
      'Only a widget in the row template of a repeater reads $item.',
      'Only a widget in the row template of a repeater reads $index.',
      'Did you mean "$item"?',
      'Did you mean "$index"?',
    ];
    expect(hintsOf()).toEqual(hints);
    expect(hintsOf({ scopeRoots: [] })).toEqual(hints);
  });

  it('lists the row names in a message only for a widget in a row template', () => {
    const pageBody = { body: [repeater('lines', [textOf('{{ $app.user }}')])] };

    const { issues } = validate(pageBody, { scopeRoots: ['meta'] });

    expect(issues.map((found) => found.message)).toEqual([
      'The expression "$app.user" in prop "text" of a widget reads "$app", and a page body cannot read it. A page body reads $form, $errors, $formIsInvalid, $fn, $log, $item, $index and $meta.',
    ]);
  });

  it('accepts `$item` and `$index` in each text of a widget in a row template', () => {
    const row = [
      textinput('lines.items.qty', {
        label: 'Line {{ $index + 1 }}: {{ $item.name }}',
        'label.late': { key: 'line', params: { name: '$item.name' } },
        include: { when: '$item.visible === true' },
        props: { placeholder: '{{ $item.hint }}' },
      }),
      repeater('lines.items.parts', [
        textinput('lines.items.parts.items.code', { label: '{{ $index }} {{ $item.code }}' }),
      ]),
    ];
    const pageBody = { states: { late: '$form.late === true' }, body: [repeater('lines', row)] };

    expect(validate(pageBody, { scopeRoots: [] }).issues).toEqual([]);
  });

  it('checks only `$item` and `$index` of the names with `$` when the host gave no `scopeRoots`', () => {
    const pageBody = {
      states: { open: '$app.open === true', first: '$index === 0' },
      body: [textOf('{{ $anything.x + $meta.y + $sources.z.data }}')],
    };

    const { issues } = validate(pageBody);

    expect(issues.map((found) => `${found.code} ${found.path}`)).toEqual([
      'ROOT_NOT_ALLOWED /states/first',
    ]);
  });

  it('checks no function when the host gave no `functions`', () => {
    expect(validate({ body: [textOf('{{ $fn.anything(1, 2, 3) }}')] }).issues).toEqual([]);
  });

  it('checks only the name of a function that the host declared with no `args`', () => {
    const pageBody = { body: [textOf("{{ $fn.today(1, 'a', [2]) }}")] };

    expect(validate(pageBody, { functions: FUNCTIONS }).issues).toEqual([]);
  });

  it('checks no arg of a read of a function that is no call of it', () => {
    const pageBody = { body: [textOf('{{ $fn.sumOf.length }} {{ $fn.sumOf }}')] };

    expect(validate(pageBody, { functions: FUNCTIONS }).issues).toEqual([]);
  });

  it('ends for a named shape that refers to itself and marks no image', () => {
    const catalog: AppCatalog = {
      tree: {
        kind: 'display',
        events: [],
        props: { root: { $ref: '#/$defs/node' } },
        $defs: {
          node: {
            type: 'object',
            properties: { nodes: { type: 'array', items: { $ref: '#/$defs/node' } } },
          },
        },
      },
    };
    const body = [{ kind: 'display', type: 'tree', props: { root: { nodes: [{}] } } }];

    expect(validatePageBody({ body }, { catalog, imageOrigins: [] }).issues).toEqual([]);
  });

  it('reads braces with no `{{` before them as text', () => {
    const pageBody = { body: [textinput('name', { label: 'a }} b { c } d', defaultValue: '}}' })] };

    expect(validate(pageBody).issues).toEqual([]);
  });

  it('does not count parentheses for the depth of an expression', () => {
    const expression = `${'('.repeat(40)}$form.a${')'.repeat(40)}`;

    expect(validate({ body: [textOf(`{{ ${expression} }}`)] }).issues).toEqual([]);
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

  it('names only the upper limit of a layout with a lower limit of 1', () => {
    const catalog: AppCatalog = {
      ...VALUE_CATALOG,
      pair: { kind: 'layout', events: [], minChildren: 1, maxChildren: 2 },
    };

    const { issues } = validatePageBody({ body: [layoutWith('pair', 3)] }, { catalog });

    expect(issues.map((found) => found.message)).toEqual([
      `Invalid "children" of widget "box": expected at most 2 widgets, got 3 widgets.${COUNTED_CHILDREN}`,
    ]);
  });

  it('gives no advice about a layout widget for a layout that takes no child', () => {
    const catalog: AppCatalog = {
      ...VALUE_CATALOG,
      divider: { kind: 'layout', events: [], maxChildren: 0 },
    };

    const { issues } = validatePageBody({ body: [layoutWith('divider', 1)] }, { catalog });

    expect(issues.map((found) => found.message)).toEqual([
      'Invalid "children" of widget "box": expected exactly 0 widgets, got 1 widget. A widget that "include" or "exclude" hides counts too.',
    ]);
  });

  it('checks a first value against a named shape of the entry', () => {
    const catalog: AppCatalog = {
      code: {
        kind: 'input',
        events: [],
        defaultValue: { $ref: '#/$defs/code' },
        $defs: { code: { type: 'string' } },
      },
    };

    const { issues } = validatePageBody({ body: [inputWith('code', 5)] }, { catalog });

    expect(issues.map((found) => `${found.code} ${found.path}`)).toEqual([
      'INVALID_TYPE /body/0/defaultValue',
    ]);
  });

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
    /** Validates a list of wrong values, and counts the texts that the messages quote. */
    const validateItems = (itemCount: number) => {
      // The validator reads a catalog object one time, so each call gets its own.
      const catalog: AppCatalog = {
        list: { kind: 'display', events: [], props: { items: { type: 'array', items: longEnum } } },
      };
      const items = Array.from({ length: itemCount }, () => 'nam1');
      const stringify = vi.spyOn(JSON, 'stringify');
      try {
        const { issues } = validatePageBody(
          { body: [{ kind: 'display', type: 'list', props: { items } }] },
          { catalog },
        );
        return { issues, quotedCount: stringify.mock.calls.length };
      } finally {
        stringify.mockRestore();
      }
    };

    const fullList = validateItems(101);
    const manyItems = validateItems(10_000);

    expect(fullList.quotedCount).toBeGreaterThan(100);
    expect(manyItems.issues).toHaveLength(101);
    expect(manyItems.issues[99].message).toContain('Did you mean "name1"?');
    expect(manyItems.issues[100].message).toContain('found 10000 issues');
    expect(manyItems.quotedCount).toBe(fullList.quotedCount);
  });

  /** Counts the calls of a method during one call of the validator. */
  function validateAndCount(
    calls: { mock: { calls: unknown[] }; mockRestore: () => void },
    body: unknown[],
    options: Options,
  ) {
    try {
      return { issues: validate({ body }, options).issues, count: calls.mock.calls.length };
    } finally {
      calls.mockRestore();
    }
  }

  it.each<[string, (count: number, hasFault: boolean) => unknown[]]>([
    [
      'wrong first values',
      (count, hasFault) => {
        return [
          inputWith(
            'tags',
            Array.from({ length: count }, () => (hasFault ? 5 : 'a')),
          ),
        ];
      },
    ],
    [
      'layouts with a wrong number of children',
      (count, hasFault) => {
        return Array.from({ length: count }, (_unused, index) => ({
          ...layoutWith(hasFault ? 'split' : 'grid', 1),
          uid: `box${index}`,
        }));
      },
    ],
  ])('builds no text of a message after the list is full, for %s', (_name, bodyOf) => {
    const options = { catalog: VALUE_CATALOG };
    // The first call with a catalog also checks the catalog.
    validate({ body: [] }, options);
    /** Counts the texts that only the messages quote. The names of the widgets are quoted too. */
    const validateBody = (count: number) => {
      const quote = () => vi.spyOn(JSON, 'stringify');
      const wrong = validateAndCount(quote(), bodyOf(count, true), options);
      const right = validateAndCount(quote(), bodyOf(count, false), options);
      expect(right.issues).toEqual([]);
      return { issues: wrong.issues, quotedCount: wrong.count - right.count };
    };

    const fullList = validateBody(101);
    const manyFaults = validateBody(3000);

    expect(fullList.quotedCount).toBeGreaterThanOrEqual(100);
    expect(manyFaults.issues).toHaveLength(101);
    expect(manyFaults.issues[100].message).toContain('found 3000 issues');
    expect(manyFaults.quotedCount).toBe(fullList.quotedCount);
  });

  it('builds no list of the allowed origins after the list of issues is full', () => {
    const options = { catalog: IMAGE_CATALOG, imageOrigins: IMAGE_ORIGINS };
    validate({ body: [] }, options);
    const validateImages = (count: number) => {
      const photo = 'https://a.example.com/1.png';
      const body = [avatars({ people: Array.from({ length: count }, () => ({ photo })) })];
      return validateAndCount(vi.spyOn(Array.prototype, 'join'), body, options);
    };

    const fullList = validateImages(101);
    const manyFaults = validateImages(3000);

    expect(fullList.count).toBeGreaterThanOrEqual(100);
    expect(manyFaults.issues).toHaveLength(101);
    expect(manyFaults.issues[100].message).toContain('found 3000 issues');
    expect(manyFaults.count).toBe(fullList.count);
  });

  it('does not copy a long key for each image below it', () => {
    const catalog: AppCatalog = {
      album: {
        kind: 'display',
        events: [],
        props: {
          photos: {
            additionalProperties: { type: 'array', items: { type: 'string', format: 'image-url' } },
          },
        },
      },
    };
    const photos = Array.from({ length: 5000 }, () => 'https://a.example.com/1.png');
    const props = { photos: { ['a'.repeat(1_000_000)]: photos } };
    const start = performance.now();

    const { issues } = validatePageBody(
      { body: [{ kind: 'display', type: 'album', props }] },
      { catalog, imageOrigins: [] },
    );

    expect(performance.now() - start).toBeLessThan(2000);
    // The path of the first issue fills the list.
    expect(issues).toHaveLength(2);
    expect(issues[1].message).toContain('found 5000 issues');
  });

  it.each<[string, (index: number) => AppPropShape]>([
    ['each refer to the next one', (index) => ({ items: { $ref: `#/$defs/shape${index + 1}` } })],
    ['all refer to one shape', () => ({ items: { $ref: '#/$defs/shape10000' } })],
  ])('finds an image behind 10,000 named shapes that %s', (_name, shapeAt) => {
    const lastIndex = 10_000;
    const $defs: Record<string, AppPropShape> = {
      [`shape${lastIndex}`]: { type: 'string', format: 'image-url' },
    };
    const props: Record<string, AppPropShape> = {};
    for (let index = 0; index < lastIndex; index += 1) {
      $defs[`shape${index}`] = shapeAt(index);
      props[`prop${index}`] = { $ref: `#/$defs/shape${index}` };
    }
    const catalog: AppCatalog = { album: { kind: 'display', events: [], props, $defs } };
    const lastProp = { [`prop${lastIndex - 1}`]: ['https://a.example.com/1.png'] };
    const start = performance.now();

    const { issues } = validatePageBody(
      { body: [{ kind: 'display', type: 'album', props: lastProp }] },
      { catalog, imageOrigins: [] },
    );

    // A search of all named shapes for each prop takes more than a minute.
    expect(performance.now() - start).toBeLessThan(5000);
    expect(issues.map((found) => `${found.code} ${found.path}`)).toEqual([
      `ORIGIN_NOT_ALLOWED /body/0/props/prop${lastIndex - 1}/0`,
    ]);
  });

  it('reads an image one time when two branches of a union lead to it at each level', () => {
    let tree: object = { photo: 'https://a.example.com/1.png' };
    // With two reads at each level, this value would need 2 ** 40 reads.
    for (let level = 0; level < 40; level += 1) {
      tree = { nodes: [tree] };
    }

    const { issues } = validate(
      { body: [avatars({ tree })] },
      { catalog: IMAGE_CATALOG, imageOrigins: [] },
    );

    expect(issues.map((found) => found.path)).toEqual([
      `/body/0/props/tree${'/nodes/0'.repeat(40)}/photo`,
    ]);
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

describe('validatePageBody, for a page body with many expressions', () => {
  /** Runs the function, and checks that it needs less than two seconds. */
  function validateInTime(pageBody: unknown, options?: Options) {
    const start = performance.now();
    const result = validate(pageBody, options);
    expect(performance.now() - start).toBeLessThan(2000);
    return result;
  }

  it('reads a text of a million open braces one time', () => {
    const { issues } = validateInTime({ body: [textOf('{{'.repeat(1_000_000))] });

    expect(issues).toHaveLength(1);
    expect(issues[0].code).toBe('INVALID_EXPRESSION');
    expect(issues[0].message).toContain('the "{{" at index 0 has no "}}" after it');
  });

  it('counts each empty part of a long text, and looks only for the braces of each part', () => {
    const partCount = 20_000;
    const indexOf = vi.spyOn(String.prototype, 'indexOf');
    let searchCount: number;
    let issues: readonly AppIssue[];
    try {
      ({ issues } = validate({ body: [textOf('{{}}'.repeat(partCount))] }));
      searchCount = indexOf.mock.calls.length;
    } finally {
      indexOf.mockRestore();
    }

    expect(issues).toHaveLength(101);
    expect(issues[99].message).toContain('the {{ }} at index 396 is empty');
    expect(issues[100].message).toContain(`found ${partCount} issues`);
    expect(searchCount).toBeLessThan(2 * partCount + 1000);
  });

  it('counts each issue of a text with a `{{` after the list of issues is full', () => {
    const longText = `{{ ${'a'.repeat(500_000)}`;
    const widgets = Array.from({ length: 2000 }, () => custom({ props: { data: [longText] } }));

    const { issues } = validate({ body: widgets });

    expect(issues).toHaveLength(101);
    expect(issues[100].message).toContain('found 2000 issues');
  });

  it('reads the names of a long chain of states in one pass', () => {
    const names = Array.from({ length: 1500 }, (_unused, index) => {
      return Array.from({ length: index + 1 }, () => 'a').join(':');
    });
    const states = Object.fromEntries(names.map((name) => [name, '$form.a']));

    const { issues } = validateInTime({ states, body: [] });

    // The joined text of 28 states is the first one with more nodes than an expression can have.
    expect(issues.map((found) => found.path)).toEqual([`/states/${names[27]}`]);
    expect(issues[0].message).toContain('The expression has 83 AST nodes. The limit is 80.');
  });

  it('keeps nothing for a part of the name of a state', () => {
    // Memory for each part of such a name ends a process with a small heap.
    const name = `a${':a'.repeat(200_000)}`;
    const EngineMap = globalThis.Map;
    let mapCount = 0;
    class CountedMap<Key, Value> extends EngineMap<Key, Value> {
      constructor(entries?: Iterable<readonly [Key, Value]>) {
        super(entries);
        mapCount += 1;
      }
    }
    vi.stubGlobal('Map', CountedMap);
    let issues: readonly AppIssue[];
    try {
      ({ issues } = validate({ states: { [name]: '$form.a' }, body: [] }));
    } finally {
      vi.unstubAllGlobals();
    }

    expect(issues).toEqual([]);
    expect(mapCount).toBeLessThan(100);
  });

  it('does not read the long text of a state again for each state below it', () => {
    const names = Array.from({ length: 400 }, (_unused, index) => {
      return Array.from({ length: index + 1 }, () => 'a').join(':');
    });
    const states = {
      ...Object.fromEntries(names.map((name) => [name, '$form.a'])),
      a: `$form.a === '${'x'.repeat(2_000_000)}'`,
    };

    const { issues } = validateInTime({ states, body: [] });

    expect(issues.map((found) => found.path)).toEqual(['/states/a']);
  });

  it('counts each state that a form refuses after the list of issues is full', () => {
    const states: Record<string, string> = {};
    for (let index = 0; index < 150; index += 1) {
      states[`state${index}`] = `${'!'.repeat(28)}$form.flag`;
      states[`state${index}:child`] = '$form.flag';
    }

    const { issues } = validate({ states, body: [] });

    expect(issues).toHaveLength(101);
    expect(issues[0].path).toBe('/states/state0:child');
    expect(issues[100].message).toContain('found 150 issues');
  });

  it('reads the functions of the host as often for many unknown functions as for 200', () => {
    const functionCount = 300;
    const functions = Object.fromEntries(
      Array.from({ length: functionCount }, (_unused, index) => [`function${index}`, {}]),
    );
    /** Validates widgets that each call an unknown function, and counts the reads of the list. */
    const validateWidgets = (widgetCount: number) => {
      const body = Array.from({ length: widgetCount }, () => textOf('{{ $fn.functio1() }}'));
      const objectKeys = vi.spyOn(Object, 'keys');
      try {
        const { issues } = validate({ body }, { functions });
        const reads = objectKeys.mock.results.filter(({ value }) => value.length === functionCount);
        return { issues, readCount: reads.length };
      } finally {
        objectKeys.mockRestore();
      }
    };

    const fewWidgets = validateWidgets(200);
    const manyWidgets = validateWidgets(5000);

    expect(fewWidgets.issues[0].message).toContain('"function99", and 200 more. Did you mean');
    expect(manyWidgets.issues).toHaveLength(101);
    expect(manyWidgets.issues[100].message).toContain('found 5000 issues');
    expect(fewWidgets.readCount).toBeGreaterThan(0);
    expect(manyWidgets.readCount).toBe(fewWidgets.readCount);
  });

  it('gives no hint for a function when the host has more than 500 functions', () => {
    const functions = Object.fromEntries(
      Array.from({ length: 501 }, (_unused, index) => [`function${index}`, {}]),
    );

    const { issues } = validate({ body: [textOf('{{ $fn.functio1() }}')] }, { functions });

    expect(issues).toHaveLength(1);
    expect(issues[0].message).toContain('"function99", and 401 more.');
    expect(issues[0].message).not.toContain('Did you mean');
  });

  it('counts each issue of an expression one time after the list of issues is full', () => {
    const wrongTexts = [
      '{{ $form. }}',
      '{{ () }}',
      '{{ name }}',
      '{{ $item.a }}',
      '{{ $app.a }}',
      '{{ $fn.other() }}',
      '{{ $fn.sumOf() }}',
      '{{ $fn.sumOf(1) }}',
      '{{ }}',
      '{{ $form.a',
    ];
    const options = { scopeRoots: [], functions: FUNCTIONS };
    const fill = Array.from({ length: 100 }, () => textOf('{{ }}'));

    for (const wrongText of wrongTexts) {
      const widgets = [
        textOf(wrongText),
        textinput('a', { label: wrongText, include: { when: "'x'" } }),
        custom({ props: { data: { list: [wrongText] } } }),
      ];
      const alone = validate({ body: widgets }, options);
      const afterFullList = validate({ body: [...fill, ...widgets] }, options);

      expect(alone.issues.length, wrongText).toBeGreaterThanOrEqual(4);
      const total = 100 + alone.issues.length;
      expect(afterFullList.issues[100].message, wrongText).toContain(`found ${total} issues`);
    }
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
      '- at "/saveStarted/event": Unknown key "event" on a host event. Allowed keys: events, description. Did you mean "events"?',
    ],
    [
      'a description that is no text',
      { saveStarted: { description: 3 } },
      '- at "/saveStarted/description": Invalid value of "description" on a host event: expected a string, got the number 3.',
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
      '- at "/allowedWidget": Unknown key "allowedWidget" on the options. Allowed keys: catalog, allowedWidgets, hostEvents, validators, functions, imageOrigins, scopeRoots. Did you mean "allowedWidgets"?',
    ],
    [
      'a key that is near no name of an option',
      { strict: true },
      '- at "/strict": Unknown key "strict" on the options. Allowed keys: catalog, allowedWidgets, hostEvents, validators, functions, imageOrigins, scopeRoots.',
    ],
    [
      'an unknown key that has no value',
      { hostEvent: undefined },
      '- at "/hostEvent": Unknown key "hostEvent" on the options. Allowed keys: catalog, allowedWidgets, hostEvents, validators, functions, imageOrigins, scopeRoots. Did you mean "hostEvents"?',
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

  it('accepts the option `requests` of the other function only with the value `undefined`', () => {
    // TypeScript accepts this value for a key whose type is `never`.
    expect(validate({ body: [] }, { requests: undefined }).issues).toEqual([]);

    const options = { requests: {} } as unknown as Options;

    expect(() => validate({ body: [] }, options)).toThrow(
      '- at "/requests": Unknown key "requests" on the options. Allowed keys: catalog, allowedWidgets, hostEvents, validators, functions, imageOrigins, scopeRoots.',
    );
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
        '- at "/allowedWidget": Unknown key "allowedWidget" on the options. Allowed keys: catalog, allowedWidgets, hostEvents, validators, functions, imageOrigins, scopeRoots. Did you mean "allowedWidgets"?',
        '- at "/hostEvent": Unknown key "hostEvent" on the options. Allowed keys: catalog, allowedWidgets, hostEvents, validators, functions, imageOrigins, scopeRoots. Did you mean "hostEvents"?',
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
        '- at "/catalogue": Unknown key "catalogue" on the options. Allowed keys: catalog, allowedWidgets, hostEvents, validators, functions, imageOrigins, scopeRoots. Did you mean "catalog"?',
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
