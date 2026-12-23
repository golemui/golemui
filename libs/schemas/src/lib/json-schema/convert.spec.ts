import { describe, expect, it } from 'vitest';
import { fromJsonSchema } from './convert';
import {
  type ConvertOptions,
  type Diagnostic,
  type FormWidgetJson,
  type JsonSchema,
  type Localizable,
  type Preset,
  type Rule,
} from './types';

/**
 * A minimal widget set, so the specs show that the walker holds no widget knowledge: groups for
 * objects and tuples, lists for arrays, a choice for enums and one input per scalar type.
 */
const fakePreset = (overrides: Partial<Preset> = {}): Preset => {
  const group = (children: FormWidgetJson[], title?: Localizable): FormWidgetJson => ({
    kind: 'layout',
    type: 'group',
    children,
    props: { title },
  });
  return {
    name: 'fake',
    rules: [
      {
        name: 'enum',
        when: (node) =>
          node.type !== 'object' &&
          (Array.isArray(node.schema['enum']) || Array.isArray(node.schema['oneOf'])),
        build: (node, context) => ({
          kind: 'input',
          type: 'choice',
          path: node.path,
          label: context.label(node),
          validator: context.validator(node),
          props: { options: context.enumOptions(node) },
        }),
      },
      {
        name: 'object',
        when: (node) => node.type === 'object',
        build: (node, context) => group(context.buildChildren(node), context.label(node)),
      },
      {
        name: 'tuple',
        when: (node) => node.type === 'array' && Array.isArray(node.schema['prefixItems']),
        build: (node, context) => group(context.buildChildren(node)),
      },
      {
        name: 'array',
        when: (node) => node.type === 'array',
        build: (node, context) => {
          const item = context.item(node);
          return {
            kind: 'input',
            type: 'list',
            path: node.path,
            label: context.label(node),
            props: { template: item ? context.build(item) : undefined },
          };
        },
      },
      {
        name: 'scalar',
        when: (node) => node.type !== undefined && node.type !== 'null',
        build: (node, context) => ({
          kind: 'input',
          type: `${node.type}-input`,
          path: node.path,
          label: context.label(node),
          validator: context.validator(node),
        }),
      },
    ],
    widgets: {
      textarea: (node, context) => ({
        kind: 'input',
        type: 'textarea',
        path: node.path,
        label: context.label(node),
      }),
    },
    validator: (node) => {
      const validator: Record<string, unknown> = node.required ? { required: true } : {};
      for (const keyword of ['pattern', 'minLength', 'maxLength']) {
        if (keyword in node.schema) {
          validator[keyword] = node.schema[keyword];
        }
      }
      return Object.keys(validator).length > 0 ? validator : undefined;
    },
    root: (children) => [...children, { kind: 'action', type: 'submit' }],
    schemaUrl: 'https://example.com/form.schema.json',
    ...overrides,
  };
};

const convert = (schema: JsonSchema | boolean, options: Partial<ConvertOptions> = {}) =>
  fromJsonSchema(schema, { preset: fakePreset(), ...options });

/** The widgets built from the schema, without the submit button the fake preset adds. */
const formOf = (schema: JsonSchema | boolean, options: Partial<ConvertOptions> = {}) =>
  convert(schema, options).formDefinition.form.slice(0, -1);

const objectOf = (properties: JsonSchema, extra: JsonSchema = {}): JsonSchema => ({
  type: 'object',
  properties,
  ...extra,
});

const input = (path: string, fields: Partial<FormWidgetJson> = {}): FormWidgetJson => ({
  kind: 'input',
  type: 'string-input',
  path,
  ...fields,
});

const codesOf = (diagnostics: Diagnostic[]) => diagnostics.map((diagnostic) => diagnostic.code);

describe('fromJsonSchema: output', () => {
  it('builds one widget per property and lets the preset finish the list', () => {
    const result = convert(
      objectOf(
        {
          email: { type: 'string', title: 'E-mail address' },
          firstName: { type: 'string' },
          age: { type: 'integer' },
        },
        { required: ['email'] },
      ),
    );

    expect(result).toEqual({
      formDefinition: {
        $schema: 'https://example.com/form.schema.json',
        form: [
          input('email', { label: 'E-mail address', validator: { required: true } }),
          input('firstName', { label: 'First Name' }),
          input('age', { type: 'integer-input', label: 'Age' }),
          { kind: 'action', type: 'submit' },
        ],
      },
      diagnostics: [],
    });
  });

  it('groups a nested object and writes full dot paths', () => {
    const form = formOf(
      objectOf({
        address: objectOf({ street: { type: 'string' } }, { title: 'Delivery address' }),
      }),
    );

    expect(form).toEqual([
      {
        kind: 'layout',
        type: 'group',
        props: { title: 'Delivery address' },
        children: [input('address.street', { label: 'Street' })],
      },
    ]);
  });

  it('uses the items token in the paths of array items', () => {
    const form = formOf(
      objectOf({ lines: { type: 'array', items: objectOf({ quantity: { type: 'integer' } }) } }),
    );

    expect(form[0].props?.['template']).toEqual({
      kind: 'layout',
      type: 'group',
      props: {},
      children: [input('lines.items.quantity', { type: 'integer-input', label: 'Quantity' })],
    });
  });

  it('gives tuple positions index paths, required up to minItems', () => {
    const form = formOf(
      objectOf({
        point: {
          type: 'array',
          prefixItems: [{ type: 'number' }, { type: 'number' }],
          minItems: 1,
        },
      }),
    );

    expect(form[0].children).toEqual([
      input('point.0', { type: 'number-input', validator: { required: true } }),
      input('point.1', { type: 'number-input' }),
    ]);
  });

  it('writes the known keys in a fixed order and removes undefined values', () => {
    const [widget] = formOf(objectOf({ name: { type: 'string' } }));

    expect(Object.keys(widget)).toEqual(['kind', 'type', 'path', 'label']);
  });

  it('passes the form definition to transform last', () => {
    const result = convert(objectOf({ name: { type: 'string' } }), {
      transform: (definition) => ({ ...definition, states: { ready: 'true' } }),
    });

    expect(result.formDefinition.states).toEqual({ ready: 'true' });
  });

  it('writes no $schema when the preset has no schema URL', () => {
    const result = convert(objectOf({}), { preset: fakePreset({ schemaUrl: undefined }) });

    expect(result.formDefinition).not.toHaveProperty('$schema');
  });

  it('builds enum options with labels', () => {
    const [widget] = formOf(
      objectOf({ size: { enum: ['sm', 'lg'], enumNames: ['Small', 'Large'] } }),
    );

    expect(widget.props?.['options']).toEqual([
      { label: 'Small', value: 'sm' },
      { label: 'Large', value: 'lg' },
    ]);
  });
});

describe('fromJsonSchema: layers', () => {
  const bio = { type: 'string', title: 'Bio' };
  const markRule = (type: string) => ({
    when: (node: { name?: string }) => node.name === 'bio',
    build: (node: { path: string }) => input(node.path, { type }),
  });

  it('lets a user rule win over the preset rules', () => {
    const [widget] = formOf(objectOf({ bio }), { rules: [markRule('user-rule')] });

    expect(widget.type).toBe('user-rule');
  });

  it('lets the vendor keyword win over the user rules', () => {
    const [widget] = formOf(objectOf({ bio: { ...bio, 'x-golemui': { widget: 'textarea' } } }), {
      rules: [markRule('user-rule')],
    });

    expect(widget.type).toBe('textarea');
  });

  it('lets a $defs override win over the vendor keyword', () => {
    const schema = objectOf(
      { bio: { $ref: '#/$defs/LongText' } },
      { $defs: { LongText: { type: 'string', 'x-golemui': { widget: 'textarea' } } } },
    );

    const [widget] = formOf(schema, { overrides: { '$defs/LongText': { widget: 'markdown' } } });

    expect(widget.type).toBe('markdown');
  });

  it('lets a path override win over a $defs override', () => {
    const schema = objectOf(
      { bio: { $ref: '#/$defs/LongText' } },
      { $defs: { LongText: { type: 'string' } } },
    );

    const [widget] = formOf(schema, {
      overrides: { '$defs/LongText': { widget: 'markdown' }, bio: { widget: 'textarea' } },
    });

    expect(widget.type).toBe('textarea');
  });

  it('merges the patch fields from the least to the most specific layer', () => {
    const schema = objectOf(
      {
        bio: {
          $ref: '#/$defs/LongText',
          'x-golemui': { label: 'From the keyword', props: { keyword: 1 } },
        },
      },
      { $defs: { LongText: { type: 'string' } } },
    );

    const [widget] = formOf(schema, {
      rules: [{ match: { $name: 'bio' }, label: 'From the rule', props: { rule: 1 } }],
      overrides: {
        '$defs/LongText': { label: 'From the definition', props: { definition: 1 } },
        bio: { props: { path: 1 } },
      },
    });

    expect(widget.label).toBe('From the definition');
    expect(widget.props).toEqual({ rule: 1, keyword: 1, definition: 1, path: 1 });
  });

  it.each([
    ['a path override', { overrides: { bio: { skip: true } } }, bio],
    ['the vendor keyword', {}, { ...bio, 'x-golemui': { skip: true } }],
    ['a declarative rule', { rules: [{ match: { $name: 'bio' }, skip: true }] }, bio],
  ])('leaves out a node that %s skips', (_, options, bioSchema) => {
    const form = formOf(objectOf({ bio: bioSchema, name: { type: 'string' } }), options);

    expect(form.map((widget) => widget.path)).toEqual(['name']);
  });

  it('reads a custom vendor keyword, or none', () => {
    const schema = objectOf({
      bio: { ...bio, 'x-form': { widget: 'textarea' }, 'x-golemui': { widget: 'markdown' } },
    });

    expect(formOf(schema, { vendorKeyword: 'x-form' })[0].type).toBe('textarea');
    expect(formOf(schema, { vendorKeyword: false })[0].type).toBe('string-input');
  });

  it('reports a vendor keyword value that is not an object', () => {
    const result = convert(objectOf({ bio: { ...bio, 'x-golemui': 'textarea' } }));

    expect(result.diagnostics).toEqual([
      expect.objectContaining({ code: 'invalid-hint', path: 'bio', pointer: '/properties/bio' }),
    ]);
  });

  it('orders properties by the order of a layer, with * for the rest', () => {
    const schema = objectOf({
      a: { type: 'string' },
      b: { type: 'string' },
      c: { type: 'string' },
      d: { type: 'string' },
    });
    const pathsOf = (options: Partial<ConvertOptions>) =>
      formOf(schema, options).map((widget) => widget.path);

    expect(pathsOf({ overrides: { '': { order: ['c', '*', 'a'] } } })).toEqual([
      'c',
      'b',
      'd',
      'a',
    ]);
    expect(pathsOf({ overrides: { '': { order: ['d'] } } })).toEqual(['d', 'a', 'b', 'c']);
    expect(pathsOf({ rules: [{ match: { $path: '' }, order: ['b', '*'] }] })).toEqual([
      'b',
      'a',
      'c',
      'd',
    ]);
  });
});

describe('fromJsonSchema: rules', () => {
  const schema = objectOf({
    email: { type: 'string', format: 'email' },
    bio: { type: 'string' },
  });

  it('lets a declarative rule without widget patch what the next rule builds', () => {
    const [email] = formOf(schema, {
      rules: [{ match: { format: 'email' }, props: { icon: 'mail' } }],
    });

    expect(email).toEqual(input('email', { label: 'Email', props: { icon: 'mail' } }));
  });

  it('lets a declarative rule with widget build that widget', () => {
    const [, bio] = formOf(schema, {
      rules: [{ match: { $name: 'bio' }, widget: 'textarea', label: 'About you' }],
    });

    expect(bio).toEqual(input('bio', { type: 'textarea', label: 'About you' }));
  });

  it('lets a predicate rule change one detail of the default with next()', () => {
    const [email] = formOf(schema, {
      rules: [
        {
          when: (node) => node.name === 'email',
          build: (_node, context) => ({ ...(context.next() as FormWidgetJson), size: 6 }),
        },
      ],
    });

    expect(email).toEqual(input('email', { label: 'Email', size: 6 }));
  });

  it('moves to the next rule when a rule returns undefined, and renders nothing for null', () => {
    const form = formOf(schema, {
      rules: [
        { when: (node) => node.name === 'email', build: () => undefined },
        { when: (node) => node.name === 'bio', build: () => null },
      ],
    });

    expect(form).toEqual([input('email', { label: 'Email' })]);
  });

  it('reports a rule that throws and builds the node with the next rule', () => {
    const result = convert(schema, {
      rules: [
        {
          name: 'broken',
          when: (node) => node.name === 'bio',
          build: () => {
            throw new Error('boom');
          },
        },
        { match: { $name: { $regex: '(' } }, widget: 'textarea' },
      ],
    });

    expect(result.formDefinition.form[1]).toEqual(input('bio', { label: 'Bio' }));
    expect(result.diagnostics).toEqual([
      expect.objectContaining({ severity: 'warning', code: 'rule-error', path: 'email' }),
      expect.objectContaining({
        severity: 'warning',
        code: 'rule-error',
        path: 'bio',
        message: expect.stringContaining('broken threw (boom)'),
      }),
      expect.objectContaining({ severity: 'warning', code: 'rule-error', path: 'bio' }),
    ]);
  });

  it('builds a plain input for a widget the preset does not know', () => {
    const result = convert(objectOf({ color: { type: 'string' } }, { required: ['color'] }), {
      overrides: { color: { widget: 'colorPicker' } },
    });

    expect(result.formDefinition.form[0]).toEqual(
      input('color', { type: 'colorPicker', label: 'Color', validator: { required: true } }),
    );
    expect(result.diagnostics).toEqual([
      expect.objectContaining({ severity: 'info', code: 'custom-widget', path: 'color' }),
    ]);
  });

  it('reports a node that no rule builds and leaves it out', () => {
    const result = convert(objectOf({ nothing: { type: 'null' }, name: { type: 'string' } }));

    expect(result.formDefinition.form.map((widget) => widget.path)).toEqual(['name', undefined]);
    expect(result.diagnostics).toEqual([
      expect.objectContaining({ severity: 'error', code: 'unsupported-shape', path: 'nothing' }),
    ]);
  });

  it('names a schema without a type "untyped" when no rule builds it', () => {
    const result = convert(objectOf({ nothing: { description: 'Anything' } }));

    expect(result.diagnostics.map((diagnostic) => diagnostic.message)).toEqual([
      'No rule can build this untyped schema, so it is not rendered.',
    ]);
  });

  it('lets a user rule build the root, never a preset rule', () => {
    const form = formOf(schema, {
      rules: [
        {
          when: (node) => node.path === '',
          build: (node, context) => ({
            kind: 'layout',
            type: 'tabs',
            children: context.buildChildren(node),
          }),
        },
      ],
    });

    expect(form).toEqual([
      {
        kind: 'layout',
        type: 'tabs',
        children: [input('email', { label: 'Email' }), input('bio', { label: 'Bio' })],
      },
    ]);
  });

  it('lets a builder report a diagnostic on the current node', () => {
    const result = convert(schema, {
      rules: [
        {
          when: (node) => node.name === 'bio',
          build: (_node, context) => {
            context.diagnostic({ severity: 'info', code: 'note', message: 'Checked.' });
            return context.next();
          },
        },
      ],
    });

    expect(result.diagnostics).toEqual([
      {
        severity: 'info',
        code: 'note',
        message: 'Checked.',
        path: 'bio',
        pointer: '/properties/bio',
      },
    ]);
  });
});

describe('fromJsonSchema: diagnostics', () => {
  it.each([
    ['an array root', { type: 'array', items: { type: 'string' } }],
    ['an untyped root', {}],
    ['a false root', false],
  ])('reports %s and builds an empty form', (_, schema) => {
    const result = convert(schema as JsonSchema | boolean);

    expect(result.formDefinition.form).toEqual([{ kind: 'action', type: 'submit' }]);
    expect(codesOf(result.diagnostics)).toEqual(['root-not-object']);
  });

  it('never throws for a value that is not a schema', () => {
    const result = convert(42 as unknown as JsonSchema);

    expect(result.formDefinition.form).toEqual([{ kind: 'action', type: 'submit' }]);
    expect(codesOf(result.diagnostics)).toEqual(['invalid-schema']);
  });

  it('gives normalization problems the form path and the input pointer', () => {
    const result = convert(objectOf({ owner: { $ref: '#/$defs/Missing' } }));

    expect(result.formDefinition.form).toHaveLength(1);
    expect(result.diagnostics).toEqual([
      expect.objectContaining({
        severity: 'error',
        code: 'unresolved-ref',
        path: 'owner',
        pointer: '/properties/owner',
      }),
    ]);
  });

  it('points at the definition for a node reached through a $ref', () => {
    const result = convert(
      objectOf(
        { shipping: { $ref: '#/$defs/Address' } },
        { $defs: { Address: objectOf({ code: { type: 'string', not: { const: '' } } }) } },
      ),
    );

    expect(result.diagnostics).toEqual([
      expect.objectContaining({
        code: 'unsupported-keyword',
        path: 'shipping.code',
        pointer: '/$defs/Address/properties/code',
      }),
    ]);
  });

  it('resolves refs against refRoot, e.g. an OpenAPI document', () => {
    const openApi = { components: { schemas: { Tag: { type: 'string' } } } };

    const form = formOf(objectOf({ tag: { $ref: '#/components/schemas/Tag' } }), {
      refRoot: openApi,
    });

    expect(form).toEqual([input('tag', { label: 'Tag' })]);
  });

  it('stops a recursive schema at maxRefDepth and reports where', () => {
    const result = convert({
      $ref: '#/$defs/Category',
      $defs: {
        Category: objectOf({ name: { type: 'string' }, parent: { $ref: '#/$defs/Category' } }),
      },
    });

    const [name, parent] = result.formDefinition.form;
    expect(name.path).toBe('name');
    expect(parent.children?.map((child) => child.path)).toEqual(['parent.name']);
    expect(result.diagnostics).toEqual([
      expect.objectContaining({
        severity: 'warning',
        code: 'recursive-ref',
        path: 'parent.parent',
      }),
    ]);
  });

  describe('with a list rule that needs an item', () => {
    const rules = fakePreset().rules.flatMap((rule): Rule[] => {
      switch (rule.name) {
        case 'array':
          return [
            {
              ...rule,
              build: (node, context) =>
                context.item(node) === undefined ? undefined : rule.build(node, context),
            },
          ];
        case 'scalar':
          return [{ ...rule, when: (node) => node.type === 'string' }];
        default:
          return [rule];
      }
    });
    const convertList = (schema: JsonSchema) => convert(schema, { preset: fakePreset({ rules }) });
    const problemsOf = (schema: JsonSchema) =>
      convertList(schema).diagnostics.map(
        ({ severity, code, path }) => `${severity} ${code} at ${path}`,
      );

    it('gives a recursive list only the warning about the recursion', () => {
      const schema = {
        $ref: '#/$defs/Category',
        $defs: {
          Category: objectOf({
            name: { type: 'string' },
            children: { type: 'array', items: { $ref: '#/$defs/Category' } },
          }),
        },
      };

      expect(problemsOf(schema)).toEqual([
        'warning recursive-ref at children.items.children.items',
      ]);
      expect(convertList(schema).formDefinition.form[1]).toMatchObject({
        path: 'children',
        props: { template: { children: [{ path: 'children.items.name' }] } },
      });
    });

    it('gives a list only the error about the schema of its item', () => {
      expect(
        problemsOf(objectOf({ lines: { type: 'array', items: { $ref: '#/$defs/Missing' } } })),
      ).toEqual(['error unresolved-ref at lines.items']);
      expect(problemsOf(objectOf({ lines: { type: 'array', items: 5 } }))).toEqual([
        'error invalid-schema at lines.items',
      ]);
    });

    it('gives an error for a field and for a list whose ref only points to itself', () => {
      const schema = objectOf(
        {
          field: { $ref: '#/$defs/Loop' },
          list: { type: 'array', items: { $ref: '#/$defs/Loop' } },
        },
        { $defs: { Loop: { $ref: '#/$defs/Loop' } } },
      );

      expect(problemsOf(schema)).toEqual([
        'error unresolved-ref at field',
        'error unresolved-ref at list.items',
      ]);
    });

    it.each([
      ['no items', { type: 'array' }],
      ['items that are `false`', { type: 'array', items: false }],
    ])('reports a list with %s', (_case, lines) => {
      expect(problemsOf(objectOf({ lines }))).toEqual(['error unsupported-shape at lines']);
    });
  });

  it.each([
    ['not', { type: 'string', not: { const: 'x' } }],
    ['contains', { type: 'array', items: { type: 'string' }, contains: { const: 'x' } }],
    ['patternProperties', objectOf({}, { patternProperties: { '^x-': { type: 'string' } } })],
    ['additionalProperties', objectOf({}, { additionalProperties: { type: 'string' } })],
    ['oneOf', { oneOf: [{ type: 'string' }, { type: 'number' }] }],
    ['anyOf', { anyOf: [{ type: 'string', maxLength: 3 }, objectOf({})] }],
    ['if', { type: 'string', if: { minLength: 3 }, then: { maxLength: 9 } }],
    ['dependentRequired', { type: 'string', dependentRequired: { a: ['b'] } }],
  ])('reports %s as not supported', (keyword, field) => {
    const result = convert(objectOf({ field }));

    expect(result.diagnostics).toContainEqual(
      expect.objectContaining({
        severity: 'warning',
        code: 'unsupported-keyword',
        path: 'field',
        message: expect.stringContaining(`\`${keyword}\``),
      }),
    );
  });

  it.each([[{}], [true], [false]])(
    'gives no warning about free-form keys for `additionalProperties: %j`',
    (additionalProperties) => {
      const field = objectOf({ name: { type: 'string' } }, { additionalProperties });

      expect(convert(objectOf({ field })).diagnostics).toEqual([]);
    },
  );

  it('leaves out a property whose name has a dot, and warns about a numeric one', () => {
    const result = convert(objectOf({ 'a.b': { type: 'string' }, '0': { type: 'string' } }));

    expect(result.formDefinition.form.map((widget) => widget.path)).toEqual(['0', undefined]);
    expect(codesOf(result.diagnostics).sort()).toEqual([
      'invalid-property-name',
      'numeric-property-name',
    ]);
  });

  it('removes the later of two widgets on one path and reports it', () => {
    const result = convert(objectOf({ first: { type: 'string' }, second: { type: 'string' } }), {
      rules: [{ when: (node) => node.path !== '', build: () => input('shared') }],
    });

    expect(result.formDefinition.form.map((widget) => widget.path)).toEqual(['shared', undefined]);
    expect(result.diagnostics).toEqual([
      expect.objectContaining({
        severity: 'error',
        code: 'duplicate-path',
        path: 'second',
        pointer: '/properties/second',
      }),
    ]);
  });

  it('keeps a repeater template whose uid an earlier widget has, without the uid, and reports it', () => {
    const address = {
      type: 'object',
      'x-golemui': { uid: 'address' },
      properties: { street: { type: 'string' } },
    };
    const result = convert({
      type: 'object',
      $defs: { Address: address },
      properties: {
        billing: { $ref: '#/$defs/Address' },
        shipping: { type: 'array', items: { $ref: '#/$defs/Address' } },
      },
    });

    const [billing, shipping] = result.formDefinition.form;
    const template = shipping.props?.['template'] as FormWidgetJson;
    expect(billing.uid).toBe('address');
    expect(template.uid).toBeUndefined();
    expect(template.children?.map((widget) => widget.path)).toEqual(['shipping.items.street']);
    expect(result.diagnostics).toEqual([
      expect.objectContaining({
        severity: 'warning',
        code: 'duplicate-uid',
        message:
          'Two widgets have the uid `address`. The later one is a repeater template, so its uid is removed.',
      }),
    ]);
  });

  it('stops after maxNodes and reports it once', () => {
    const result = convert(
      objectOf({ a: { type: 'string' }, b: { type: 'string' }, c: { type: 'string' } }),
      { maxNodes: 2 },
    );

    expect(result.formDefinition.form.map((widget) => widget.path)).toEqual(['a', 'b', undefined]);
    expect(result.diagnostics).toEqual([
      expect.objectContaining({
        severity: 'error',
        code: 'max-nodes',
        message: expect.stringContaining('Raise `maxNodes`'),
        path: 'c',
      }),
    ]);
  });
});

describe('fromJsonSchema: discriminated unions', () => {
  const paymentUnion = {
    oneOf: [
      {
        title: 'Card',
        type: 'object',
        properties: {
          method: { const: 'card' },
          cardNumber: { type: 'string' },
          note: { type: 'string' },
        },
        required: ['method', 'cardNumber'],
      },
      {
        title: 'Bank transfer',
        type: 'object',
        properties: {
          method: { const: 'bank' },
          iban: { type: 'string' },
          note: { type: 'string' },
        },
        required: ['method', 'iban'],
      },
      {
        title: 'Cash',
        type: 'object',
        properties: { method: { const: 'cash' }, note: { type: 'string' } },
        required: ['method'],
      },
    ],
  };
  const paymentOptions = [
    { label: 'Card', value: 'card' },
    { label: 'Bank transfer', value: 'bank' },
    { label: 'Cash', value: 'cash' },
  ];

  it('builds a selector, then each branch property once with the branches that define it', () => {
    const result = convert(objectOf({ payment: paymentUnion }));

    expect(result.formDefinition.form[0]).toEqual({
      kind: 'layout',
      type: 'group',
      props: { title: 'Payment' },
      children: [
        input('payment.method', {
          type: 'choice',
          label: 'Method',
          validator: { required: true },
          props: { options: paymentOptions },
        }),
        input('payment.cardNumber', {
          label: 'Card Number',
          include: { when: '$form.payment?.method === "card"' },
          validator: { required: true },
        }),
        input('payment.note', { label: 'Note' }),
        input('payment.iban', {
          label: 'Iban',
          include: { when: '$form.payment?.method === "bank"' },
          validator: { required: true },
        }),
      ],
    });
    expect(result.diagnostics).toEqual([]);
  });

  it('shows a property of some branches for each of those branches', () => {
    const union = structuredClone(paymentUnion);
    delete (union.oneOf[2].properties as Record<string, unknown>)['note'];

    const note = formOf(objectOf({ payment: union }))[0].children?.find(
      (child) => child.path === 'payment.note',
    );

    expect(note?.include).toEqual({
      when: '($form.payment?.method === "card" || $form.payment?.method === "bank")',
    });
  });

  it('reports a property the branches define differently and uses the first definition', () => {
    const union = structuredClone(paymentUnion);
    union.oneOf[1].properties['note'] = { type: 'string', maxLength: 5 } as { type: string };

    const result = convert(objectOf({ payment: union }));

    expect(result.diagnostics).toEqual([
      expect.objectContaining({ code: 'branch-schema-conflict', path: 'payment.note' }),
    ]);
  });

  it('puts the selector where the object declares the discriminator, keeping its title', () => {
    const form = formOf(
      objectOf(
        { amount: { type: 'number' }, method: { type: 'string', title: 'Pay with' } },
        { required: ['method'], ...paymentUnion },
      ),
    );

    expect(form.map((widget) => widget.path)).toEqual([
      'amount',
      'method',
      'cardNumber',
      'note',
      'iban',
    ]);
    expect(form[1]).toEqual(
      input('method', {
        type: 'choice',
        label: 'Pay with',
        validator: { required: true },
        props: { options: paymentOptions },
      }),
    );
    expect(form[2].include).toEqual({ when: '$form.method === "card"' });
  });

  it('keeps a declared property instead of a branch copy and reports the difference', () => {
    const result = convert(objectOf({ note: { type: 'string', title: 'Comment' } }, paymentUnion));
    const union = structuredClone(paymentUnion);
    union.oneOf[0].properties['note'] = { type: 'string', title: 'Comment' } as { type: string };
    union.oneOf[1].properties['note'] = { type: 'string', title: 'Comment' } as { type: string };
    union.oneOf[2].properties['note'] = { type: 'string', title: 'Comment' } as { type: string };
    const matching = convert(objectOf({ note: { type: 'string', title: 'Comment' } }, union));

    const paths = result.formDefinition.form.map((widget) => widget.path);
    expect(paths.filter((path) => path === 'note')).toHaveLength(1);
    expect(codesOf(result.diagnostics)).toEqual([
      'branch-schema-conflict',
      'branch-schema-conflict',
      'branch-schema-conflict',
    ]);
    expect(matching.diagnostics).toEqual([]);
  });

  it('reads the discriminator through $item in the rows of an array', () => {
    const [lines] = formOf(objectOf({ payments: { type: 'array', items: paymentUnion } }));
    const template = lines.props?.['template'] as FormWidgetJson;

    expect(template.children?.[1]).toEqual(
      input('payments.items.cardNumber', {
        label: 'Card Number',
        include: { when: '$item.method === "card"' },
        validator: { required: true },
      }),
    );
  });

  it('uses the OpenAPI discriminator, its mapping and the definition names', () => {
    const openApi = {
      components: {
        schemas: {
          Cat: objectOf({ petType: { type: 'string' }, lives: { type: 'integer' } }),
          Dog: objectOf({ petType: { type: 'string' }, bark: { type: 'boolean' } }),
        },
      },
    };
    const pet = {
      oneOf: [{ $ref: '#/components/schemas/Cat' }, { $ref: '#/components/schemas/Dog' }],
      discriminator: { propertyName: 'petType', mapping: { cat: '#/components/schemas/Cat' } },
    };

    const [group] = formOf(objectOf({ pet }), { refRoot: openApi });

    expect(group.children?.[0].props?.['options']).toEqual([
      { label: 'Cat', value: 'cat' },
      { label: 'Dog', value: 'Dog' },
    ]);
    expect(group.children?.[2].include).toEqual({ when: '$form.pet?.petType === "Dog"' });
  });

  it('splits a string value with a dot followed by a digit', () => {
    const plan = {
      oneOf: [
        objectOf({ version: { const: 'v1.2' }, legacy: { type: 'boolean' } }),
        objectOf({ version: { const: 'v2' }, modern: { type: 'boolean' } }),
      ],
    };

    const [group] = formOf(objectOf({ plan }));

    expect(group.children?.[1].include).toEqual({ when: '$form.plan?.version === "v1." + "2"' });
  });

  it('renders every branch property optional and visible without a discriminator', () => {
    const result = convert(
      objectOf({
        contact: {
          oneOf: [
            objectOf({ email: { type: 'string' } }, { required: ['email'] }),
            objectOf({ phone: { type: 'string' } }, { required: ['phone'] }),
          ],
        },
      }),
    );

    expect(result.formDefinition.form[0].children).toEqual([
      input('contact.email', { label: 'Email' }),
      input('contact.phone', { label: 'Phone' }),
    ]);
    expect(result.diagnostics).toEqual([
      expect.objectContaining({ severity: 'warning', code: 'no-discriminator', path: 'contact' }),
    ]);
  });

  it('builds a union at the root', () => {
    const form = formOf(paymentUnion);

    expect(form.map((widget) => widget.path)).toEqual(['method', 'cardNumber', 'note', 'iban']);
    expect(form[1].include).toEqual({ when: '$form.method === "card"' });
  });

  it('lets the layers change the selector like any other node', () => {
    const [group] = formOf(objectOf({ payment: paymentUnion }), {
      overrides: { 'payment.method': { label: 'How to pay', props: { layout: 'row' } } },
    });

    expect(group.children?.[0].label).toBe('How to pay');
    expect(group.children?.[0].props?.['layout']).toBe('row');
  });
});

describe('fromJsonSchema: conditionals', () => {
  const address = {
    type: 'object',
    properties: {
      country: { type: 'string', enum: ['US', 'NL'] },
      zip: { type: 'string' },
      city: { type: 'string' },
    },
    required: ['country'],
    if: { properties: { country: { const: 'US' } }, required: ['country'] },
    then: {
      properties: { zip: { pattern: '^[0-9]{5}$' }, state: { type: 'string' } },
      required: ['zip', 'state'],
    },
    else: { properties: { zip: { pattern: '^[0-9]{4}[A-Z]{2}$' } } },
  };

  it('compiles if/then/else into states, state validators and a conditional property', () => {
    const result = convert(address);
    const { states, form } = result.formDefinition;

    expect(states).toEqual({ if01: '$form.country === "US"', if02: '!($form.country === "US")' });
    expect(form.slice(0, -1)).toEqual([
      {
        kind: 'input',
        type: 'choice',
        path: 'country',
        label: 'Country',
        validator: { required: true },
        props: {
          options: [
            { label: 'US', value: 'US' },
            { label: 'NL', value: 'NL' },
          ],
        },
      },
      // Placed after `country`, the property the condition reads.
      input('state', {
        label: 'State',
        include: { when: '$form.country === "US"' },
        validator: { required: true },
      }),
      input('zip', {
        label: 'Zip',
        'validator.if01': { required: true, pattern: '^[0-9]{5}$' },
        'validator.if02': { pattern: '^[0-9]{4}[A-Z]{2}$' },
      }),
      input('city', { label: 'City' }),
    ]);
    expect(result.diagnostics).toEqual([]);
  });

  it('writes the states before the form', () => {
    expect(Object.keys(convert(address).formDefinition)).toEqual(['$schema', 'states', 'form']);
  });

  it('compiles dependentRequired into a required state', () => {
    const result = convert(
      objectOf(
        { card: { type: 'string' }, billing: { type: 'string', maxLength: 50 } },
        { dependentRequired: { card: ['billing'] } },
      ),
    );

    expect(result.formDefinition.states).toEqual({ dep01: '$form.card !== undefined' });
    expect(result.formDefinition.form[1]).toEqual(
      input('billing', {
        label: 'Billing',
        validator: { maxLength: 50 },
        'validator.dep01': { required: true, maxLength: 50 },
      }),
    );
  });

  it.each([
    ['dependentSchemas', 'dependentSchemas'],
    ['draft-07 dependencies', 'dependencies'],
  ])('compiles %s: new properties become conditional', (_, keyword) => {
    const form = formOf(
      objectOf(
        { card: { type: 'string' }, name: { type: 'string' } },
        {
          [keyword]: {
            card: { properties: { cvc: { type: 'string' } }, required: ['cvc'] },
          },
        },
      ),
    );

    expect(form.map((widget) => widget.path)).toEqual(['card', 'cvc', 'name']);
    expect(form[1]).toEqual(
      input('cvc', {
        label: 'Cvc',
        include: { when: '$form.card !== undefined' },
        validator: { required: true },
      }),
    );
  });

  it('joins the conditions that make one field required into one state', () => {
    const result = convert(
      objectOf(
        { a: { type: 'string' }, b: { type: 'string' }, target: { type: 'string' } },
        {
          allOf: [
            { if: { required: ['a'] }, then: { required: ['target'] } },
            { if: { required: ['b'] }, then: { required: ['target'] } },
          ],
        },
      ),
    );

    expect(result.formDefinition.states).toEqual({
      required01: '($form.a !== undefined) || ($form.b !== undefined)',
    });
    expect(result.formDefinition.form[2]['validator.required01']).toEqual({ required: true });
  });

  describe('several conditions that constrain one field', () => {
    /** The schema of `code`, with a text `a`, `b` and `c` for the conditions. */
    const withConditions = (allOf: unknown[], code: Record<string, unknown> = {}) =>
      objectOf(
        {
          a: { type: 'string' },
          b: { type: 'string' },
          c: { type: 'string' },
          code: { type: 'string', ...code },
        },
        { allOf },
      );

    it('writes one state and one validator for each condition, each with the rules of the field', () => {
      const result = convert(
        withConditions(
          [
            { if: { required: ['a'] }, then: { properties: { code: { pattern: '^a' } } } },
            { if: { required: ['b'] }, then: { properties: { code: { maxLength: 3 } } } },
          ],
          { minLength: 1 },
        ),
      );

      expect(result.formDefinition.states).toEqual({
        if01: '$form.a !== undefined',
        if02: '$form.b !== undefined',
      });
      expect(result.formDefinition.form[3]).toEqual(
        input('code', {
          label: 'Code',
          validator: { minLength: 1 },
          'validator.if01': { minLength: 1, pattern: '^a' },
          'validator.if02': { minLength: 1, maxLength: 3 },
        }),
      );
      expect(result.diagnostics).toEqual([]);
    });

    it('joins the constraints of two conditionals with the same condition into one validator', () => {
      const result = convert(
        withConditions([
          { if: { required: ['a'] }, then: { properties: { code: { minLength: 2 } } } },
          { if: { required: ['a'] }, then: { properties: { code: { maxLength: 3 } } } },
          { if: { required: ['a'] }, then: { required: ['code'] } },
        ]),
      );

      expect(result.formDefinition.states).toEqual({ if01: '$form.a !== undefined' });
      expect(result.formDefinition.form[3]).toEqual(
        input('code', {
          label: 'Code',
          'validator.if01': { required: true, minLength: 2, maxLength: 3 },
        }),
      );
      expect(result.diagnostics).toEqual([]);
    });

    it('joins only the conditions that add nothing but required', () => {
      const result = convert(
        withConditions([
          { if: { required: ['a'] }, then: { required: ['code'] } },
          { if: { required: ['b'] }, then: { properties: { code: { maxLength: 3 } } } },
          { if: { required: ['c'] }, then: { required: ['code'] } },
        ]),
      );

      expect(result.formDefinition.states).toEqual({
        required01: '($form.a !== undefined) || ($form.c !== undefined)',
        if01: '$form.b !== undefined',
      });
      expect(result.formDefinition.form[3]).toEqual(
        input('code', {
          label: 'Code',
          'validator.required01': { required: true },
          'validator.if01': { maxLength: 3 },
        }),
      );
      expect(result.diagnostics).toEqual([]);
    });

    it('applies every branch of two conditionals with then and else', () => {
      const result = convert(
        withConditions([
          {
            if: { required: ['a'] },
            then: { properties: { code: { minLength: 1 } } },
            else: { properties: { code: { minLength: 2 } } },
          },
          {
            if: { required: ['b'] },
            then: { properties: { code: { maxLength: 8 } } },
            else: { properties: { code: { maxLength: 9 } } },
          },
        ]),
      );

      expect(result.formDefinition.form[3]).toEqual(
        input('code', {
          label: 'Code',
          'validator.if01': { minLength: 1 },
          'validator.if02': { minLength: 2 },
          'validator.if03': { maxLength: 8 },
          'validator.if04': { maxLength: 9 },
        }),
      );
      expect(result.diagnostics).toEqual([]);
    });
  });

  it('keeps the first of two patterns that one condition adds, and reports the other one', () => {
    const result = convert(
      objectOf(
        { a: { type: 'string' }, code: { type: 'string' } },
        {
          allOf: [
            { if: { required: ['a'] }, then: { properties: { code: { pattern: '^x' } } } },
            { if: { required: ['a'] }, then: { properties: { code: { pattern: 'y$' } } } },
          ],
        },
      ),
    );

    expect(result.formDefinition.form[1]['validator.if01']).toEqual({ pattern: '^x' });
    expect(result.diagnostics).toEqual([
      expect.objectContaining({
        code: 'allof-conflict',
        path: 'code',
        pointer: '/allOf/1/then/properties/code',
      }),
    ]);
  });

  it('points at each branch that disagrees with the field', () => {
    const result = convert(
      objectOf(
        { a: { type: 'string' }, b: { type: 'string' }, code: { type: 'string', pattern: '^E' } },
        {
          allOf: [
            { if: { required: ['a'] }, then: { properties: { code: { pattern: '^x' } } } },
            { if: { required: ['b'] }, then: { properties: { code: { pattern: 'y$' } } } },
          ],
        },
      ),
    );

    expect(result.diagnostics.map(({ code, pointer }) => [code, pointer])).toEqual([
      ['allof-conflict', '/allOf/0/then/properties/code'],
      ['allof-conflict', '/allOf/1/then/properties/code'],
    ]);
  });

  describe('a field whose validator is set by an option, a hint or a rule', () => {
    const schemaWith = (code: JsonSchema = {}, branch: JsonSchema = { maxLength: 30 }) =>
      objectOf(
        {
          a: { type: 'string' },
          b: { type: 'string' },
          code: { type: 'string', minLength: 1, ...code },
        },
        {
          allOf: [
            { if: { required: ['a'] }, then: { required: ['code'] } },
            { if: { required: ['b'] }, then: { properties: { code: branch } } },
          ],
        },
      );
    const validator = { pattern: '^ES', messages: { pattern: 'Starts with ES' } };

    it.each([
      ['a path override', {}, { overrides: { code: { validator } } }],
      ['the vendor keyword', { 'x-golemui': { validator } }, {}],
      ['a declarative rule', {}, { rules: [{ match: { $name: 'code' }, validator }] }],
    ])('has the rules of %s in each state validator', (_, code, options) => {
      const result = convert(schemaWith(code), options);

      expect(result.formDefinition.form[2]).toEqual(
        input('code', {
          label: 'Code',
          validator,
          'validator.if01': { ...validator, required: true },
          'validator.if02': { ...validator, maxLength: 30 },
        }),
      );
      expect(result.diagnostics).toEqual([]);
    });

    it.each([
      [{ maxLength: 20 }, { maxLength: 30 }, { maxLength: 20 }],
      [{ maxLength: 40 }, { maxLength: 30 }, { maxLength: 30 }],
      [{ minLength: 5 }, { minLength: 3 }, { minLength: 5 }],
      [{ minLength: 2 }, { minLength: 3 }, { minLength: 3 }],
    ])('has the stricter limit of %j and the condition %j', (own, branch, expected) => {
      const result = convert(schemaWith({}, branch), { overrides: { code: { validator: own } } });

      expect(result.formDefinition.form[2]['validator.if02']).toEqual(expected);
      expect(result.diagnostics).toEqual([]);
    });

    it('requires a value under the condition, also when the option does not', () => {
      const result = convert(schemaWith(), {
        overrides: { code: { validator: { required: false } } },
      });

      expect(result.formDefinition.form[2]['validator.if01']).toEqual({ required: true });
    });

    it('adds the limit of the condition when the option has the limit null', () => {
      const result = convert(schemaWith(), {
        overrides: { code: { validator: { maxLength: null } } },
      });

      expect(result.formDefinition.form[2]['validator.if02']).toEqual({ maxLength: 30 });
    });

    it('has the rules of the property when the widget is built without a validator', () => {
      const result = convert(schemaWith(), { overrides: { code: { widget: 'textarea' } } });

      expect(result.formDefinition.form[2]).toEqual(
        input('code', {
          type: 'textarea',
          label: 'Code',
          'validator.if01': { required: true, minLength: 1 },
          'validator.if02': { minLength: 1, maxLength: 30 },
        }),
      );
      expect(result.diagnostics).toEqual([]);
    });

    it('adds the rules of the condition when the property has no rule of its own', () => {
      const schema = objectOf(
        { b: { type: 'string' }, code: { type: 'string' } },
        { if: { required: ['b'] }, then: { properties: { code: { maxLength: 30 } } } },
      );
      const result = convert(schema, { overrides: { code: { validator } } });

      expect(result.formDefinition.form[1]['validator.if01']).toEqual({
        ...validator,
        maxLength: 30,
      });
    });

    it('joins two validators with the same type', () => {
      const preset = fakePreset({
        validator: (node) => ({ type: node.type, maxLength: node.schema['maxLength'] }),
      });
      const result = convert(schemaWith(), {
        preset,
        overrides: { code: { validator: { type: 'string', pattern: '^ES' } } },
      });

      expect(result.formDefinition.form[2]['validator.if02']).toEqual({
        type: 'string',
        pattern: '^ES',
        maxLength: 30,
      });
      expect(result.diagnostics).toEqual([]);
    });

    it('keeps a limit that is a text with an expression, and reports the one of the condition', () => {
      const own = { maxLength: '{{ $form.limit }}' };
      const result = convert(schemaWith(), { overrides: { code: { validator: own } } });

      expect(result.formDefinition.form[2]['validator.if02']).toEqual(own);
      expect(codesOf(result.diagnostics)).toEqual(['overlay-limit']);
    });

    it('keeps the rule of the option when a condition has another value, and reports it', () => {
      const result = convert(schemaWith({}, { pattern: '[0-9]$' }), {
        overrides: { code: { validator } },
      });

      expect(result.formDefinition.form[2]['validator.if02']).toEqual(validator);
      expect(result.diagnostics).toEqual([
        {
          severity: 'warning',
          code: 'overlay-limit',
          message:
            'The validator that is set for `code` and a condition have a different `pattern`. The one of the condition is not applied.',
          path: 'code',
          pointer: '/properties/code',
        },
      ]);
    });

    it.each([
      ['a text with an expression', '{{ $form.rules }}' as const],
      ['another type', { type: 'custom', digits: true }],
    ])('writes no state validator for %s, and reports it one time', (_, own) => {
      const result = convert(schemaWith(), { overrides: { code: { validator: own } } });

      expect(result.formDefinition.states).toBeUndefined();
      expect(result.formDefinition.form[2]).toEqual(
        input('code', { label: 'Code', validator: own }),
      );
      expect(result.diagnostics).toEqual([
        {
          severity: 'warning',
          code: 'overlay-limit',
          message:
            'The validator that is set for `code` cannot be joined with the constraints of a condition, so they are not applied.',
          path: 'code',
          pointer: '/properties/code',
        },
      ]);
    });
  });

  describe('a condition on the property that chooses the branch of a union', () => {
    const branchOf = (method: string) => ({
      type: 'object',
      properties: { method: { const: method } },
      required: ['method'],
    });
    const union = {
      oneOf: [branchOf('card'), branchOf('iban')],
      allOf: [
        { if: { required: ['a'] }, then: { properties: { method: { maxLength: 4 } } } },
        { if: { required: ['b'] }, then: { properties: { method: { minLength: 4 } } } },
      ],
    };
    const texts = { a: { type: 'string' }, b: { type: 'string' } };

    it.each([
      ['next to the union', { method: { type: 'string' } }],
      ['only in the branches', {}],
    ])('keeps the selector required when it is declared %s', (_, declared) => {
      const result = convert(objectOf({ ...texts, ...declared }, union));

      expect(result.formDefinition.form.slice(2, -1)).toEqual([
        {
          kind: 'input',
          type: 'choice',
          path: 'method',
          label: 'Method',
          validator: { required: true },
          'validator.if01': { required: true, maxLength: 4 },
          'validator.if02': { required: true, minLength: 4 },
          props: {
            options: [
              { label: 'Card', value: 'card' },
              { label: 'Iban', value: 'iban' },
            ],
          },
        },
      ]);
      expect(result.diagnostics).toEqual([]);
    });
  });

  it.each([
    ['with a discriminator', { const: 'card' }, { const: 'iban' }],
    ['without a discriminator', { type: 'string' }, { type: 'string' }],
  ])('applies a condition to a field next to a union %s', (_, first, second) => {
    const branchOf = (method: JsonSchema) => ({ type: 'object', properties: { method } });
    const result = convert(
      objectOf(
        { a: { type: 'string' }, code: { type: 'string' } },
        {
          oneOf: [branchOf(first), branchOf(second)],
          if: { required: ['a'] },
          then: { required: ['code'] },
        },
      ),
    );

    expect(result.formDefinition.form[1]).toEqual(
      input('code', { label: 'Code', 'validator.if01': { required: true } }),
    );
  });

  it('builds no selector when the schema has more nodes than maxNodes', () => {
    const branchOf = (method: string) => ({
      type: 'object',
      properties: { method: { const: method } },
    });
    const result = convert(
      objectOf({ a: { type: 'string' } }, { oneOf: [branchOf('card'), branchOf('iban')] }),
      { maxNodes: 1 },
    );

    expect(result.formDefinition.form.map((widget) => widget.path)).toEqual(['a', undefined]);
    expect(codesOf(result.diagnostics)).toEqual(['max-nodes']);
  });

  it('gives one warning for a required field when the if has no expression', () => {
    const result = convert(
      objectOf(
        { a: { type: 'string' } },
        { if: { properties: { a: { pattern: '^x' } } }, then: { required: ['x'] } },
      ),
    );

    expect(codesOf(result.diagnostics)).toEqual(['if-unsupported']);
  });

  it('reports a branch that forbids a field, and applies the other conditions', () => {
    const result = convert(
      objectOf(
        { a: { type: 'string' }, b: { type: 'string' }, code: { type: 'string' } },
        {
          allOf: [
            { if: { required: ['a'] }, then: { properties: { code: false } } },
            { if: { required: ['b'] }, then: { properties: { code: { pattern: '^x' } } } },
          ],
        },
      ),
    );

    expect(result.formDefinition.states).toEqual({ if01: '$form.b !== undefined' });
    expect(result.formDefinition.form[2]['validator.if01']).toEqual({ pattern: '^x' });
    expect(result.diagnostics).toEqual([
      {
        severity: 'warning',
        code: 'overlay-limit',
        message:
          'A condition forbids `code`. The form cannot check that a field has no value, so it does not apply this.',
        path: 'code',
        pointer: '/properties/code',
      },
    ]);
  });

  it.each([
    ['another branch defines', { x: { type: 'string' } }],
    ['nothing defines', {}],
  ])('reports a required field that %s', (_, properties) => {
    const result = convert(
      objectOf(
        { a: { type: 'string' }, b: { type: 'string' } },
        {
          allOf: [
            { if: { required: ['a'] }, then: { properties } },
            { if: { required: ['b'] }, then: { required: ['x'] } },
          ],
        },
      ),
    );

    expect(result.diagnostics).toEqual([
      {
        severity: 'warning',
        code: 'overlay-limit',
        message:
          'A condition makes `x` required, but `x` is not declared next to the condition, so the form does not require it.',
        path: 'x',
        pointer: '/allOf/1/then',
      },
    ]);
  });

  it('makes a field required whose name every object has', () => {
    const result = convert(
      objectOf(
        { a: { type: 'string' }, toString: { type: 'string' } },
        { if: { required: ['a'] }, then: { required: ['toString'] } },
      ),
    );

    expect(result.formDefinition.form[1]).toEqual(
      input('toString', { label: 'To String', 'validator.if01': { required: true } }),
    );
  });

  it('writes a state only when a validator uses it', () => {
    const result = convert(
      objectOf(
        {
          a: { type: 'string' },
          b: { type: 'string' },
          c: { type: 'string' },
          address: objectOf({ city: { type: 'string' } }),
          code: { type: 'string' },
        },
        {
          allOf: [
            { if: { required: ['a'] }, then: { required: ['address'] } },
            { if: { required: ['b'] }, then: { properties: { code: { title: 'Code' } } } },
            { if: { required: ['c'] }, then: { required: ['code'] } },
          ],
        },
      ),
    );

    expect(result.formDefinition.states).toEqual({ if01: '$form.c !== undefined' });
    expect(result.formDefinition.form[4]).toHaveProperty(['validator.if01'], { required: true });
  });

  it('reports the constraints of a field that is not built as one input', () => {
    const result = convert(
      objectOf(
        { a: { type: 'string' }, address: objectOf({ city: { type: 'string' } }) },
        { if: { required: ['a'] }, then: { required: ['address'] } },
      ),
    );

    expect(result.diagnostics).toEqual([
      expect.objectContaining({ severity: 'warning', code: 'overlay-limit', path: 'address' }),
    ]);
  });

  it('reuses one state for the same condition', () => {
    const result = convert(
      objectOf(
        { card: { type: 'string' }, billing: { type: 'string' }, cvc: { type: 'string' } },
        { dependentRequired: { card: ['billing'] }, dependencies: { card: ['cvc'] } },
      ),
    );

    expect(result.formDefinition.states).toEqual({ dep01: '$form.card !== undefined' });
    expect(result.formDefinition.form[1]).toHaveProperty(['validator.dep01']);
    expect(result.formDefinition.form[2]).toHaveProperty(['validator.dep01']);
  });

  it('shows the branch properties always and optional when the if has no expression', () => {
    const result = convert(
      objectOf(
        { name: { type: 'string' } },
        {
          if: { properties: { name: { pattern: '^A' } } },
          then: { properties: { extra: { type: 'string' } }, required: ['extra', 'name'] },
        },
      ),
    );

    expect(result.formDefinition.states).toBeUndefined();
    expect(result.formDefinition.form.slice(0, -1)).toEqual([
      input('name', { label: 'Name' }),
      input('extra', { label: 'Extra' }),
    ]);
    expect(result.diagnostics).toEqual([
      expect.objectContaining({ severity: 'warning', code: 'if-unsupported', pointer: '/if' }),
    ]);
  });

  it('notes an if that also holds when the tested property is absent', () => {
    const result = convert(
      objectOf(
        { country: { type: 'string' } },
        { if: { properties: { country: { const: 'US' } } }, then: { required: ['country'] } },
      ),
    );

    expect(result.formDefinition.states).toEqual({
      if01: '($form.country === undefined || $form.country === "US")',
    });
    expect(result.diagnostics).toEqual([
      expect.objectContaining({ severity: 'info', code: 'if-vacuous' }),
    ]);
  });

  it('shows and hides through $item in a repeater, but cannot add state validators', () => {
    const result = convert(objectOf({ addresses: { type: 'array', items: address } }));
    const template = result.formDefinition.form[0].props?.['template'] as FormWidgetJson;

    expect(result.formDefinition.states).toBeUndefined();
    expect(template.children?.[1]).toEqual(
      input('addresses.items.state', {
        label: 'State',
        include: { when: '$item.country === "US"' },
        validator: { required: true },
      }),
    );
    expect(result.diagnostics).toEqual([
      expect.objectContaining({
        code: 'conditional-validator-in-repeater',
        path: 'addresses.items.zip',
      }),
    ]);
  });

  it('shows a property defined by both then and else always', () => {
    const [kind, detail] = formOf(
      objectOf(
        { kind: { type: 'string' } },
        {
          if: { properties: { kind: { const: 'a' } }, required: ['kind'] },
          then: { properties: { detail: { type: 'string' } } },
          else: { properties: { detail: { type: 'string' } } },
        },
      ),
    );

    expect(kind.path).toBe('kind');
    expect(detail).toEqual(input('detail', { label: 'Detail' }));
  });

  it('reports a conditional inside a conditional branch', () => {
    const result = convert(
      objectOf(
        { a: { type: 'string' } },
        {
          if: { required: ['a'] },
          then: { if: { required: ['a'] }, then: { required: ['a'] } },
        },
      ),
    );

    expect(codesOf(result.diagnostics)).toEqual(['nested-conditional']);
  });

  it('compiles the conditionals of a nested object with paths below it', () => {
    const [group] = formOf(objectOf({ shipping: address }));

    expect(convert(objectOf({ shipping: address })).formDefinition.states).toEqual({
      if01: '$form.shipping?.country === "US"',
      if02: '!($form.shipping?.country === "US")',
    });
    expect(group.children?.[1].include).toEqual({ when: '$form.shipping?.country === "US"' });
  });
});
