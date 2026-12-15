import Ajv2020 from 'ajv/dist/2020';
import { beforeEach, describe, expect, it } from 'vitest';
import { golemForm } from '@golemui/gui-shared/internals';
import {
  type GetSchema,
  registerGolemSchemas,
  specValidationErrorsLogger,
} from '../schema.spec.utils';

const SCHEMA_ID_UNDER_TEST = 'https://golemui.com/schemas/gui/components/card.schema.json';

const text = {
  uid: 'text',
  kind: 'display',
  type: 'typography',
  props: { text: 'Up to 20 seats.' },
};

const card = (props: Record<string, unknown>, children: unknown[] = [text]) => ({
  uid: 'plan',
  kind: 'layout',
  type: 'card',
  props,
  children,
});

describe('Card schema validation', () => {
  let validate: GetSchema;

  beforeEach(() => {
    const ajv = new Ajv2020({ allErrors: true, strict: false, verbose: true });
    registerGolemSchemas(ajv);
    validate = ajv.getSchema(SCHEMA_ID_UNDER_TEST) as GetSchema;
    if (!validate) {
      throw new Error(`Schema ${SCHEMA_ID_UNDER_TEST} was not found in the registry.`);
    }
  });

  const expectValid = (widget: unknown) => {
    const isValid = validate(widget);
    if (!isValid) specValidationErrorsLogger(validate, widget);
    expect(isValid).toBe(true);
  };

  const hasError = (keyword: string, instancePath: string) =>
    validate.errors?.some((e) => e.keyword === keyword && e.instancePath === instancePath);

  describe('Valid configurations', () => {
    it('validates a card with a body only, typed through golemForm', () => {
      const formDef = golemForm().create({
        form: [
          {
            uid: 'plan',
            kind: 'layout',
            type: 'card',
            props: { body: 'text' },
            children: [
              {
                uid: 'text',
                kind: 'display',
                type: 'typography',
                props: { text: 'Up to 20 seats.' },
              },
            ],
          },
        ],
      });

      expectValid(formDef.form.children[0]);
    });

    it('validates every region and prop, with an accordion in the body', () => {
      const formDef = golemForm().create({
        form: [
          {
            uid: 'proPlan',
            kind: 'layout',
            type: 'card',
            props: {
              title: 'Pro',
              subtitle: 'For teams up to 20',
              headingLevel: 'h2',
              variant: 'elevated',
              media: 'proPlanMedia',
              body: 'proPlanBody',
              footer: 'proPlanActions',
            },
            children: [
              {
                uid: 'proPlanMedia',
                kind: 'display',
                type: 'image',
                props: { src: '/img/pro.png', alt: 'Team working together', ratio: '16/9' },
              },
              {
                uid: 'proPlanBody',
                kind: 'layout',
                type: 'accordion',
                props: {
                  sections: [
                    { uid: 'features', label: "What's included" },
                    { uid: 'limits', label: 'Limits' },
                  ],
                },
                children: [
                  {
                    uid: 'features',
                    kind: 'display',
                    type: 'markdownText',
                    props: { md: '- Unlimited forms\n- SSO' },
                  },
                  {
                    uid: 'limits',
                    kind: 'display',
                    type: 'typography',
                    props: { text: 'Up to 20 seats.' },
                  },
                ],
              },
              {
                uid: 'proPlanActions',
                kind: 'action',
                type: 'link',
                label: 'Choose Pro',
                props: { href: '/checkout?plan=pro', variant: 'button' },
              },
            ],
          },
        ],
      });

      expectValid(formDef.form.children[0]);
    });

    it('validates translated texts, state-scoped props and interpolated values', () => {
      expectValid(
        card({
          title: { key: 'plans.pro.title', default: 'Pro' },
          subtitle: '{{ $form.seats }} seats',
          'title.compact': 'Pro',
          'variant.compact': 'filled',
          'headingLevel.compact': 'h4',
          'body.compact': 'text',
          variant: '{{ $form.highlighted ? "elevated" : "outlined" }}',
          body: 'text',
        }),
      );
    });

    it('validates a card with no props, which the MCP lint reports', () => {
      expectValid({ kind: 'layout', type: 'card', children: [text] });
    });
  });

  describe('Invalid configurations', () => {
    it('fails on a subtitle without a title', () => {
      expect(validate(card({ subtitle: 'For teams', body: 'text' }))).toBe(false);
      expect(hasError('dependentRequired', '/props')).toBe(true);
    });

    for (const [prop, value] of [
      ['variant', 'shiny'],
      ['headingLevel', 'h1'],
    ] as const) {
      it(`fails on ${prop}: "${value}"`, () => {
        expect(validate(card({ [prop]: value, body: 'text' }))).toBe(false);
        expect(hasError('enum', `/props/${prop}`)).toBe(true);
      });
    }

    it('fails on four children', () => {
      expect(validate(card({ body: 'text' }, [text, text, text, text]))).toBe(false);
      expect(hasError('maxItems', '/children')).toBe(true);
    });

    it('fails without children', () => {
      expect(validate(card({}, []))).toBe(false);
      expect(hasError('minItems', '/children')).toBe(true);
      expect(validate({ kind: 'layout', type: 'card', props: {} })).toBe(false);
      expect(hasError('required', '')).toBe(true);
    });

    for (const region of ['media', 'body', 'footer']) {
      it(`fails on a ${region} that is not a uid`, () => {
        expect(validate(card({ [region]: 3 }))).toBe(false);
        expect(validate(card({ [region]: '' }))).toBe(false);
        expect(hasError('minLength', `/props/${region}`)).toBe(true);
      });
    }

    it('fails on an href, which a card does not take', () => {
      expect(validate(card({ body: 'text', href: '/plans/pro' }))).toBe(false);
    });

    it('fails on an event, which a card does not send', () => {
      expect(validate({ ...card({ body: 'text' }), on: { click: 'open' } })).toBe(false);
    });

    it('fails if kind or type is wrong', () => {
      expect(validate({ ...card({ body: 'text' }), kind: 'display' })).toBe(false);
    });
  });
});
