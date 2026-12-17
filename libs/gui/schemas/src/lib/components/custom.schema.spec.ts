import Ajv2020 from 'ajv/dist/2020';
import { beforeEach, describe, expect, it } from 'vitest';
import widgetsSchema from '../widgets.schema.json';
import { guiWidgetManifest } from '../widget-manifest';
import {
  type GetSchema,
  registerGolemSchemas,
  specValidationErrorsLogger,
} from '../schema.spec.utils';

const SCHEMA_ID_UNDER_TEST = 'https://golemui.com/schemas/gui/components/custom.schema.json';
const FORM_WIDGET_REF = 'https://golemui.com/schemas/gui/widgets.schema.json#/$defs/formWidget';

describe('Custom widget schema validation', () => {
  let ajv: Ajv2020;
  let validate: GetSchema;

  beforeEach(() => {
    ajv = new Ajv2020({
      allErrors: true,
      strict: false,
      verbose: true,
    });
    registerGolemSchemas(ajv);
    validate = ajv.getSchema(SCHEMA_ID_UNDER_TEST) as GetSchema;
    if (!validate) {
      throw new Error(`Schema ${SCHEMA_ID_UNDER_TEST} was not found in the registry.`);
    }
  });

  describe('Valid configurations', () => {
    it('should validate a custom input widget with an open props bag', () => {
      const widget = {
        kind: 'input',
        type: 'matTextInput',
        path: 'user.email',
        label: 'Email',
        props: { appearance: 'outline', anything: 123, nested: { ok: true } },
      };

      const isValid = validate(widget);
      if (!isValid) {
        specValidationErrorsLogger(validate, widget);
      }
      expect(isValid).toBe(true);
    });

    it('should validate a custom display widget', () => {
      const widget = { kind: 'display', type: 'heading', props: { text: 'Hello', level: 1 } };

      const isValid = validate(widget);
      if (!isValid) {
        specValidationErrorsLogger(validate, widget);
      }
      expect(isValid).toBe(true);
    });

    it('should validate a custom action widget', () => {
      const widget = {
        kind: 'action',
        type: 'matButton',
        label: 'Send',
        props: { color: 'primary' },
      };

      const isValid = validate(widget);
      if (!isValid) {
        specValidationErrorsLogger(validate, widget);
      }
      expect(isValid).toBe(true);
    });

    it('should validate a custom layout widget with children', () => {
      const widget = {
        kind: 'layout',
        type: 'acme-card',
        props: { elevation: 2 },
        children: [{ kind: 'input', type: 'textinput', path: 'name', props: {} }],
      };

      const isValid = validate(widget);
      if (!isValid) {
        specValidationErrorsLogger(validate, widget);
      }
      expect(isValid).toBe(true);
    });

    it('should accept arbitrary props keys and shapes (loose props), including suffixed prop keys', () => {
      const widget = {
        kind: 'display',
        type: 'fancyChart',
        props: {
          series: [1, 2, 3],
          options: { legend: true },
          'data-id': 'x',
          'text.myState': 'Hi',
        },
      };

      const isValid = validate(widget);
      if (!isValid) {
        specValidationErrorsLogger(validate, widget);
      }
      expect(isValid).toBe(true);
    });
  });

  describe('State-suffixed root properties', () => {
    it('should validate a custom input with suffixed label/disabled/readonly/validator', () => {
      const widget = {
        kind: 'input',
        type: 'matTextInput',
        path: 'user.email',
        label: 'Email',
        'label.myState': 'Email (active)',
        'disabled.myState': { when: '$form.locked === true' },
        'readonly.myState': true,
        'validator.myState': { type: 'string', required: true },
        props: {},
      };

      const isValid = validate(widget);
      if (!isValid) {
        specValidationErrorsLogger(validate, widget);
      }
      expect(isValid).toBe(true);
    });

    it('should validate a custom action with suffixed label/disabled', () => {
      const widget = {
        kind: 'action',
        type: 'matButton',
        label: 'Send',
        'label.myState': 'Sending...',
        'disabled.myState': true,
        props: {},
      };

      const isValid = validate(widget);
      if (!isValid) {
        specValidationErrorsLogger(validate, widget);
      }
      expect(isValid).toBe(true);
    });

    it('should validate suffixed event handlers via the shared `on` definition', () => {
      const widget = {
        kind: 'action',
        type: 'matButton',
        on: { click: 'submitForm', 'click.myState': 'cancel' },
        props: {},
      };

      const isValid = validate(widget);
      if (!isValid) {
        specValidationErrorsLogger(validate, widget);
      }
      expect(isValid).toBe(true);
    });

    it('should validate a click handler and its suffixed variant on a custom display', () => {
      const widget = {
        kind: 'display',
        type: 'acme-list',
        on: { click: 'openCustomer', 'click.myState': 'openVipCustomer' },
        props: {},
      };

      const isValid = validate(widget);
      if (!isValid) {
        specValidationErrorsLogger(validate, widget);
      }
      expect(isValid).toBe(true);
    });
  });

  describe('Invalid configurations', () => {
    it('should reject unknown root-level keys (strict root)', () => {
      // `level` belongs inside `props`, not at the root.
      const widget = { kind: 'display', type: 'heading', level: 1, props: { text: 'Hi' } };
      expect(validate(widget)).toBe(false);
    });

    it('should reject a suffixed root key on a kind that does not support it', () => {
      // `display` widgets have no root-level `disabled`, so `disabled.myState` is unevaluated.
      const widget = { kind: 'display', type: 'heading', 'disabled.myState': true, props: {} };
      expect(validate(widget)).toBe(false);
    });

    it('should reject a custom input without a path', () => {
      const widget = { kind: 'input', type: 'matTextInput', props: {} };
      expect(validate(widget)).toBe(false);
    });

    it('should reject a custom layout without children', () => {
      const widget = { kind: 'layout', type: 'acme-card', props: {} };
      expect(validate(widget)).toBe(false);
    });

    it.each(['load', 'change', 'filter', 'blur'])(
      'should reject the %s handler on a custom display',
      (name) => {
        const widget = { kind: 'display', type: 'acme-list', on: { [name]: 'handler' } };

        expect(validate(widget)).toBe(false);
        expect(validate.errors).toEqual(
          expect.arrayContaining([
            expect.objectContaining({
              instancePath: '/on',
              keyword: 'additionalProperties',
              params: { additionalProperty: name },
            }),
          ]),
        );
      },
    );

    it('should not match a built-in widget type', () => {
      const widget = { kind: 'input', type: 'textinput', path: 'name', props: {} };
      expect(validate(widget)).toBe(false);
    });
  });

  describe('formWidget oneOf resolution', () => {
    let validateFormWidget: GetSchema;

    beforeEach(() => {
      validateFormWidget = ajv.compile({ $ref: FORM_WIDGET_REF });
    });

    it('should resolve a built-in widget to its strict schema', () => {
      const widget = { kind: 'input', type: 'textinput', path: 'name', props: {} };
      const isValid = validateFormWidget(widget);
      if (!isValid) {
        specValidationErrorsLogger(validateFormWidget, widget);
      }
      expect(isValid).toBe(true);
    });

    it('should resolve an unknown widget type to the custom fallback', () => {
      const widget = { kind: 'display', type: 'heading', props: { text: 'Hi' } };
      const isValid = validateFormWidget(widget);
      if (!isValid) {
        specValidationErrorsLogger(validateFormWidget, widget);
      }
      expect(isValid).toBe(true);
    });

    it('should not mask a typo in a built-in widget (matches zero branches)', () => {
      // `icon` must be a string on a built-in textinput. The custom branch excludes built-in
      // types, so this matches no branch and errors instead of silently passing as custom.
      const widget = { kind: 'input', type: 'textinput', path: 'name', props: { icon: 123 } };
      expect(validateFormWidget(widget)).toBe(false);
    });

    it('should resolve a custom display with a click handler to the custom fallback', () => {
      const widget = { kind: 'display', type: 'acme-list', on: { click: 'openCustomer' } };
      const isValid = validateFormWidget(widget);
      if (!isValid) {
        specValidationErrorsLogger(validateFormWidget, widget);
      }
      expect(isValid).toBe(true);
    });

    it.each([
      { type: 'alert', props: { text: 'Saved' } },
      { type: 'badge', props: { text: 'New' } },
      { type: 'image', props: { src: 'a.png', alt: 'A' } },
      { type: 'markdownText', props: { md: '# Hi' } },
      { type: 'progress', props: { label: 'Loading' } },
      { type: 'spinner', props: undefined },
      {
        type: 'table',
        props: {
          caption: 'Customers',
          columns: [{ key: 'name', label: 'Name' }],
          rows: [{ name: 'Ada' }],
        },
      },
      { type: 'typography', props: { text: 'Hi' } },
    ])('should keep rejecting on on the built-in display $type', ({ type, props }) => {
      const widget = { kind: 'display', type, ...(props === undefined ? {} : { props }) };

      expect(validateFormWidget(widget)).toBe(true);
      expect(validateFormWidget({ ...widget, on: { click: 'open' } })).toBe(false);
    });
  });

  describe('knownWidgetTypes enum stays in sync with built-in component schemas', () => {
    it('should match every component schema type const plus the schema-less manifest types', () => {
      // @ts-expect-error import.meta.glob is provided by Vite/Vitest at runtime
      const componentSchemas: Record<string, any> = import.meta.glob('./*.schema.json', {
        eager: true,
        import: 'default',
      });

      const expectedTypes = new Set<string>();
      for (const path in componentSchemas) {
        const typeConst = componentSchemas[path]?.properties?.type?.const;
        if (typeof typeConst === 'string') {
          expectedTypes.add(typeConst);
        }
      }
      // Schema-less widget types are listed in the enum so they are rejected
      // instead of matching the custom fallback.
      for (const entry of guiWidgetManifest) {
        if (entry.schemaFile === undefined) {
          expectedTypes.add(entry.type);
        }
      }

      const enumTypes = new Set<string>(widgetsSchema.$defs.knownWidgetTypes.enum as string[]);

      expect([...enumTypes].sort()).toEqual([...expectedTypes].sort());
    });
  });
});
