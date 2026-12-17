import Ajv2020 from 'ajv/dist/2020';
import { describe, expect, it } from 'vitest';
import { registerGolemSchemas } from '../schema.spec.utils';

// The form gives the result of a value that is exactly one `{{ }}` with its type, in every prop
// and in `validator`. So a schema accepts such a text there, next to the own type of the prop.
// The form gives a text for any other text with `{{ }}`, so a prop that is no free text rejects
// that text.

type ComponentSchema = {
  $id: string;
  properties: {
    kind: { const: string };
    type: { const: string };
    props?: {
      properties?: Record<string, unknown>;
      required?: string[];
      dependentRequired?: Record<string, string[]>;
    };
  };
};

type Widget = { type: string; kind: string; schema: ComponentSchema };

const ONE_TEMPLATE = '{{ $form.value }}';

const ONE_TEMPLATE_TEXTS = [
  ONE_TEMPLATE,
  '{{$form.value}}',
  '{{}}',
  '{{ { a: 1 } }}',
  '{{\n  $form.value\n}}',
];

const OTHER_TEXTS = [
  ' {{ $form.value }}',
  '{{ $form.value }} ',
  '{{ $form.value }}\n',
  'Rows: {{ $form.value }}',
  '{{ $form.a }}{{ $form.b }}',
  // The first `}}` ends the expression, so a `}` follows the template.
  '{{ {a: 1}}}',
  '{{ $form.value }',
];

const ROW_TEMPLATE = {
  kind: 'layout',
  type: 'grid',
  children: [{ kind: 'input', type: 'textinput', path: 'name' }],
};

// The form builds the rows of a repeater from its template before it evaluates a value. So the
// template is a widget, never a text.
const WIDGET_TREE_PROPS: Record<string, Record<string, unknown>> = {
  repeater: { template: ROW_TEMPLATE },
};

// `custom.schema.json` is left out: it is the shape of a widget of another widget set, and it
// names no props.
// @ts-expect-error The spec type check has a module option without `import.meta`. Vite has it.
const SCHEMAS_BY_FILE = import.meta.glob<ComponentSchema>(
  ['./*.schema.json', '!./custom.schema.json'],
  { eager: true, import: 'default' },
);

const WIDGETS: Widget[] = Object.values(SCHEMAS_BY_FILE).map((schema) => ({
  type: schema.properties.type.const,
  kind: schema.properties.kind.const,
  schema,
}));

// The reference to the shared definition, as a widget schema writes it.
const ONE_TEMPLATE_REFERENCE = '../core/common.schema.json#/$defs/oneTemplate';

function schemaOfWidget(type: string): ComponentSchema {
  const widget = WIDGETS.find((candidate) => candidate.type === type);
  if (!widget) {
    throw new Error(`No schema has the widget type ${type}.`);
  }
  return widget.schema;
}

const ajv = new Ajv2020({ allErrors: true, strict: false, verbose: true });
registerGolemSchemas(ajv);

function compileProps(schema: ComponentSchema) {
  return ajv.compile({ $ref: `${schema.$id}#/properties/props` });
}

function compileWidget(schema: ComponentSchema) {
  const validate = ajv.getSchema(schema.$id);
  if (!validate) {
    throw new Error(`Schema ${schema.$id} was not found in the registry.`);
  }
  return validate;
}

function propNames(schema: ComponentSchema): string[] {
  return Object.keys(schema.properties.props?.properties ?? {});
}

/**
 * The props that the schema requires, each one with a value that the schema accepts. A prop that
 * another one needs, such as a card's `title` for its `subtitle`, is there too.
 */
function requiredProps({ type, schema }: Widget): Record<string, unknown> {
  const required = [
    ...(schema.properties.props?.required ?? []),
    ...Object.values(schema.properties.props?.dependentRequired ?? {}).flat(),
  ];
  return {
    ...Object.fromEntries(required.map((name) => [name, ONE_TEMPLATE])),
    ...WIDGET_TREE_PROPS[type],
  };
}

function inputWidget(widget: Widget, fields: Record<string, unknown>): Record<string, unknown> {
  return {
    kind: 'input',
    type: widget.type,
    path: 'field',
    props: requiredProps(widget),
    ...fields,
  };
}

describe('a value that is exactly one {{ }} in the widget schemas', () => {
  describe.each(['input', 'display', 'action', 'layout'])('the props of the %s widgets', (kind) => {
    const widgets = WIDGETS.filter((widget) => widget.kind === kind);

    it.each(widgets)('$type accepts it in every prop', (widget) => {
      const validateProps = compileProps(widget.schema);
      const widgetTreeProps = Object.keys(WIDGET_TREE_PROPS[widget.type] ?? {});
      const rejected: string[] = [];

      for (const name of propNames(widget.schema)) {
        if (widgetTreeProps.includes(name)) {
          continue;
        }
        for (const text of ONE_TEMPLATE_TEXTS) {
          if (!validateProps({ ...requiredProps(widget), [name]: text })) {
            rejected.push(`${name}: ${JSON.stringify(text)}`);
          }
        }
      }

      expect(rejected).toEqual([]);
    });

    it.each(widgets)('$type accepts it in every prop key with a state suffix', (widget) => {
      const validateProps = compileProps(widget.schema);
      const widgetTreeProps = Object.keys(WIDGET_TREE_PROPS[widget.type] ?? {});
      const rejected: string[] = [];

      for (const name of propNames(widget.schema)) {
        if (widgetTreeProps.includes(name)) {
          continue;
        }
        if (!validateProps({ ...requiredProps(widget), [`${name}.vip`]: ONE_TEMPLATE })) {
          rejected.push(`${name}.vip`);
        }
      }

      expect(rejected).toEqual([]);
    });

    it.each(widgets)(
      '$type rejects any other text with {{ }} in a prop that is no free text',
      (widget) => {
        const validateProps = compileProps(widget.schema);
        const base = requiredProps(widget);
        const accepted: string[] = [];

        for (const name of propNames(widget.schema)) {
          const isFreeText = validateProps({ ...base, [name]: 'a plain text' });
          if (isFreeText) {
            continue;
          }
          for (const text of OTHER_TEXTS) {
            if (validateProps({ ...base, [name]: text })) {
              accepted.push(`${name}: ${JSON.stringify(text)}`);
            }
            if (validateProps({ ...base, [`${name}.vip`]: text })) {
              accepted.push(`${name}.vip: ${JSON.stringify(text)}`);
            }
          }
        }

        expect(accepted).toEqual([]);
      },
    );
  });

  describe('the fields of an input', () => {
    const inputs = WIDGETS.filter((widget) => widget.kind === 'input');

    it.each(inputs)('$type accepts it as the validator, also with a state suffix', (widget) => {
      const validate = compileWidget(widget.schema);

      expect(validate(inputWidget(widget, {}))).toBe(true);
      for (const text of ONE_TEMPLATE_TEXTS) {
        expect(validate(inputWidget(widget, { validator: text })), text).toBe(true);
        expect(validate(inputWidget(widget, { 'validator.vip': text })), text).toBe(true);
      }
    });

    it.each(inputs)('$type rejects any other text as the validator', (widget) => {
      const validate = compileWidget(widget.schema);

      for (const text of ['a plain text', ...OTHER_TEXTS]) {
        expect(validate(inputWidget(widget, { validator: text })), text).toBe(false);
        expect(validate(inputWidget(widget, { 'validator.vip': text })), text).toBe(false);
      }
    });

    it.each(inputs)('$type rejects it in the fields that the form does not evaluate', (widget) => {
      const validate = compileWidget(widget.schema);

      for (const field of ['size', 'disabled', 'readonly', 'include', 'exclude']) {
        expect(validate(inputWidget(widget, { [field]: ONE_TEMPLATE })), field).toBe(false);
      }
    });
  });

  it('rejects a text as the row template of a repeater, also with a state suffix', () => {
    const validateProps = compileProps(schemaOfWidget('repeater'));

    expect(validateProps({ template: ROW_TEMPLATE })).toBe(true);
    expect(validateProps({ template: ONE_TEMPLATE })).toBe(false);
    expect(validateProps({ template: ROW_TEMPLATE, 'template.vip': ONE_TEMPLATE })).toBe(false);
  });

  describe('the shared definition', () => {
    const validate = ajv.compile({
      $ref: new URL(ONE_TEMPLATE_REFERENCE, schemaOfWidget('slider').$id).href,
    });

    it.each(ONE_TEMPLATE_TEXTS)('accepts %j', (text) => {
      expect(validate(text)).toBe(true);
    });

    it.each(['', 'a plain text', '{{', '}}', '{{}', '{}}', '{{}}}', ...OTHER_TEXTS])(
      'rejects the text %j',
      (text) => {
        expect(validate(text)).toBe(false);
      },
    );

    it.each([0, true, null, [], {}])('rejects %j, which is no text', (value) => {
      expect(validate(value)).toBe(false);
    });
  });
});
