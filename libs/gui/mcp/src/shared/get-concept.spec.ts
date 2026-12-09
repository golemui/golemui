import { describe, expect, it } from 'vitest';
import { validateFormDefinition } from '../json/validate-form-definition';
import { getConcept } from './get-concept';

// An agent copies the example of a concept into a form. So each example of this concept is a
// form definition that `validateFormDefinition` accepts with no warning.
//
// Run: npx vitest run --config libs/gui/mcp/vite.config.ts src/shared/get-concept.spec.ts

describe('the concept string-interpolation', () => {
  const concept = getConcept({ concept: 'string-interpolation' });

  it('explains a rule of a validator object that is exactly one {{ }}', () => {
    expect(concept.patterns.map((pattern) => pattern.name)).toContain(
      'A rule of a validator object that is exactly one slot',
    );
    expect(concept.rules.some((rule) => rule.includes('"minimum": "{{$form.lowest}}"'))).toBe(true);
  });

  it.each(concept.patterns)('has a valid form definition as the example of "$name"', (pattern) => {
    const result = validateFormDefinition({ formDefinition: pattern.example });

    expect(result.errors).toEqual([]);
    expect(result.interpolationWarnings).toEqual([]);
    expect(result.expressionWarnings).toEqual([]);
    expect(result.valid).toBe(true);
  });
});

describe('the concept validation', () => {
  it('names the rule values that follow the form data', () => {
    const { rules } = getConcept({ concept: 'validation' });

    expect(rules.some((rule) => rule.includes('"required": "{{$form.isCompany}}"'))).toBe(true);
  });

  it('names the two rules of a box that must be checked only under a condition, and the validator accepts them with no warning', () => {
    const { rules } = getConcept({ concept: 'validation' });
    const required = '{{$form.isCompany}}';
    const constant = '{{$form.isCompany ? true : null}}';

    expect(
      rules.some(
        (rule) =>
          rule.includes(`"required": "${required}"`) && rule.includes(`"const": "${constant}"`),
      ),
    ).toBe(true);

    const result = validateFormDefinition({
      formDefinition: {
        form: [
          {
            kind: 'input',
            type: 'checkbox',
            path: 'terms',
            label: 'I accept the terms',
            validator: { type: 'boolean', required, const: constant },
          },
        ],
      },
    });

    expect(result.errors).toEqual([]);
    expect(result.warnings).toEqual([]);
    expect(result.interpolationWarnings).toEqual([]);
    expect(result.valid).toBe(true);
  });
});
