import Ajv2020 from 'ajv/dist/2020';
import { beforeEach, describe, expect, it } from 'vitest';
import { golemForm } from '@golemui/gui-shared/internals';
import {
  type GetSchema,
  registerGolemSchemas,
  specValidationErrorsLogger,
} from '../schema.spec.utils';

const SCHEMA_ID_UNDER_TEST = 'https://golemui.com/schemas/gui/components/link.schema.json';

describe('Link schema validation', () => {
  let ajv: Ajv2020;
  let validate: GetSchema;

  beforeEach(() => {
    ajv = new Ajv2020({
      allErrors: true,
      strict: false, // Set to false to allow dynamic property patterns
      verbose: true,
    });
    registerGolemSchemas(ajv);
    validate = ajv.getSchema(SCHEMA_ID_UNDER_TEST) as GetSchema;
    if (!validate) {
      throw new Error(`Schema ${SCHEMA_ID_UNDER_TEST} was not found in the registry.`);
    }
  });

  const expectValid = (widget: unknown) => {
    const isValid = validate(widget);
    if (!isValid) {
      specValidationErrorsLogger(validate, widget);
    }
    expect(isValid).toBe(true);
  };

  const hasError = (keyword: string, instancePath: string) =>
    validate.errors?.some((e) => e.keyword === keyword && e.instancePath === instancePath);

  describe('Valid configurations', () => {
    it('should validate a minimum valid link definition', () => {
      const formDef = golemForm().create({
        form: [{ kind: 'action', type: 'link', label: 'Docs', props: { href: '/docs' } }],
      });

      expectValid(formDef.form.children[0]);
    });

    it('should validate all valid properties', () => {
      const formDef = golemForm().create({
        form: [
          {
            kind: 'action',
            type: 'link',
            label: { key: 'docs', default: 'Docs' },
            disabled: false,
            on: { click: 'openDocs' },
            props: {
              href: 'https://golemui.com/docs',
              target: '_blank',
              variant: 'outlined',
              icon: 'open_in_new',
              iconPosition: 'right',
              ariaLabel: { key: 'docs', default: 'Docs' },
              tooltip: 'Opens the docs in a new tab',
            },
          },
        ],
      });

      expectValid(formDef.form.children[0]);
    });

    it('should validate an interpolated href', () => {
      const formDef = golemForm().create({
        form: [
          {
            kind: 'action',
            type: 'link',
            label: 'Search',
            props: { href: 'https://example.com/search?q={{ $form.query }}' },
          },
        ],
      });

      expectValid(formDef.form.children[0]);
    });

    // The schema can't know what an interpolation gives, so the element checks the URL.
    it('should validate an href it does not follow, which the element renders as text', () => {
      expectValid({
        kind: 'action',
        type: 'link',
        label: 'Run',
        props: { href: 'javascript:alert(1)' },
      });
    });

    it('should validate state-scoped properties', () => {
      const formDef = golemForm().create({
        form: [
          {
            kind: 'action',
            type: 'link',
            label: 'Docs',
            'disabled.offline': true,
            props: {
              href: '/docs',
              'href.admin': '/admin/docs',
              variant: 'inline',
              'variant.isPrimary': 'button',
            },
          },
        ],
      });

      expectValid(formDef.form.children[0]);
    });
  });

  describe('Invalid configurations', () => {
    it('should fail without props', () => {
      expect(validate({ kind: 'action', type: 'link', label: 'Docs' })).toBe(false);
      expect(hasError('required', '')).toBe(true);
    });

    it('should fail without an href', () => {
      expect(validate({ kind: 'action', type: 'link', label: 'Docs', props: {} })).toBe(false);
      expect(hasError('required', '/props')).toBe(true);
    });

    it('should fail on an empty href', () => {
      expect(validate({ kind: 'action', type: 'link', props: { href: '' } })).toBe(false);
      expect(hasError('minLength', '/props/href')).toBe(true);
    });

    for (const [prop, value] of [
      ['target', '_top'],
      ['variant', 'link'],
      ['iconPosition', 'top'],
    ] as const) {
      it(`should fail on an invalid ${prop}`, () => {
        expect(
          validate({ kind: 'action', type: 'link', props: { href: '/', [prop]: value } }),
        ).toBe(false);
        expect(hasError('enum', `/props/${prop}`)).toBe(true);
      });
    }

    it('should fail on a size, which is the grid size of a widget, not a prop', () => {
      expect(validate({ kind: 'action', type: 'link', props: { href: '/', size: 'lg' } })).toBe(
        false,
      );
    });

    it('should fail on a rel, which only the element takes', () => {
      expect(validate({ kind: 'action', type: 'link', props: { href: '/', rel: 'ugc' } })).toBe(
        false,
      );
    });

    it('should fail on an actionType, which only a button has', () => {
      expect(
        validate({ kind: 'action', type: 'link', actionType: 'submit', props: { href: '/' } }),
      ).toBe(false);
    });

    it('should fail on a tooltip that is not a text', () => {
      expect(validate({ kind: 'action', type: 'link', props: { href: '/', tooltip: 3 } })).toBe(
        false,
      );
    });

    it('should fail if kind or type is wrong', () => {
      expect(validate({ kind: 'display', type: 'link', props: { href: '/' } })).toBe(false);
    });
  });
});
