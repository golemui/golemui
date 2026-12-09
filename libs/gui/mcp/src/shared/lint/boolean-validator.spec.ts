import { describe, expect, it } from 'vitest';
import { lintBooleanValidators } from './boolean-validator';

// The form gives a rule that is exactly one `{{ }}` the result of its expression. The lint reads
// the definition, so it does not know that result.
//
// Run: npx vitest run --config libs/gui/mcp/vite.config.ts src/shared/lint/boolean-validator.spec.ts

const checkboxWith = (validator: Record<string, unknown>, more: Record<string, unknown> = {}) => ({
  form: [{ kind: 'input', type: 'checkbox', path: 'terms', validator, ...more }],
});

describe('lintBooleanValidators', () => {
  it.each([
    ['required is one {{ }} and const is true', { required: '{{ $form.isCompany }}', const: true }],
    ['required is one {{ }} and there is no const', { required: '{{ $form.isCompany }}' }],
    [
      'const is one {{ }} and there is no required',
      { const: '{{ $form.isCompany ? true : null }}' },
    ],
    [
      'const is one {{ }} and required is true',
      { required: true, const: '{{ $meta.mustAccept }}' },
    ],
    [
      'both rules are one {{ }}',
      { required: '{{ $form.isCompany }}', const: '{{ $form.isCompany ? true : null }}' },
    ],
  ])('gives no finding when %s, because it does not know the result', (_case, rules) => {
    expect(lintBooleanValidators(checkboxWith({ type: 'boolean', ...rules }))).toEqual([]);
  });

  it('gives no finding for such a rule in the validator of a state', () => {
    const definition = checkboxWith(
      { type: 'boolean' },
      { 'validator.company': { type: 'boolean', required: '{{ $form.signs }}', const: true } },
    );

    expect(lintBooleanValidators(definition)).toEqual([]);
  });

  it.each([
    ['a space before the {{', ' {{ $form.isCompany }}'],
    ['a text after the }}', '{{ $form.isCompany }} yes'],
    ['two {{ }}', '{{ $form.a }}{{ $form.b }}'],
  ])('reads a required with %s as a required that is not true', (_case, required) => {
    const findings = lintBooleanValidators(
      checkboxWith({ type: 'boolean', required, const: true }),
    );

    expect(findings).toHaveLength(1);
    expect(findings[0].path).toBe('/form/0/validator');
    expect(findings[0].message).toContain('has `const` but no `required: true`');
  });

  it('still reads a const that is a text with other characters around the {{ }} as a const', () => {
    const findings = lintBooleanValidators(
      checkboxWith({ type: 'boolean', const: 'Accept: {{ $form.isCompany }}' }),
    );

    expect(findings).toHaveLength(1);
    expect(findings[0].message).toContain('has `const` but no `required: true`');
  });

  it('still gives the two findings for the rules of the definition', () => {
    const withoutConst = lintBooleanValidators(checkboxWith({ type: 'boolean', required: true }));
    const withoutRequired = lintBooleanValidators(checkboxWith({ type: 'boolean', const: true }));

    expect(withoutConst).toHaveLength(1);
    expect(withoutConst[0].message).toContain('has `required: true` but no `const`');
    expect(withoutRequired).toHaveLength(1);
    expect(withoutRequired[0].message).toContain('has `const` but no `required: true`');
    expect(
      lintBooleanValidators(checkboxWith({ type: 'boolean', required: true, const: true })),
    ).toEqual([]);
  });
});
