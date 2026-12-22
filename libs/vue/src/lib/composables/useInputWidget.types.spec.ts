import type { InputWidget, Validator } from '@golemui/core';
import { describe, expect, expectTypeOf, it } from 'vitest';
import type { useInputWidget } from './useInputWidget';

type RatingProps = { maxRating: number };
type LengthValidator = { required?: boolean; maxLength?: number };
type SchemaFunction = (value: unknown) => boolean;

type RatingWidget = ReturnType<typeof useInputWidget<number, RatingProps>>;
type TextWidget = ReturnType<typeof useInputWidget<string, RatingProps, LengthValidator>>;
type SchemaWidget = ReturnType<typeof useInputWidget<string, RatingProps, SchemaFunction>>;

describe('the types of useInputWidget', () => {
  it('types the validator of templateData with the rule `required`', () => {
    expectTypeOf<RatingWidget['templateData']['value']['validator']>().toEqualTypeOf<
      Validator | undefined
    >();

    const templateData = {} as RatingWidget['templateData']['value'];
    expectTypeOf(templateData.validator?.required).toEqualTypeOf<boolean | undefined>();
    // @ts-expect-error the name of the rule is wrong
    expect(templateData.validator?.requried).toBeUndefined();
    // @ts-expect-error the default type has no other rule
    expect(templateData.validator?.maxLength).toBeUndefined();
  });

  it('types the validator with the third type argument', () => {
    expectTypeOf<TextWidget['templateData']['value']['validator']>().toEqualTypeOf<
      LengthValidator | undefined
    >();
    expectTypeOf<SchemaWidget['templateData']['value']['validator']>().toEqualTypeOf<
      SchemaFunction | undefined
    >();
  });

  it('keeps the types of the other fields of templateData', () => {
    type TemplateData = RatingWidget['templateData']['value'];

    expectTypeOf<TemplateData['value']>().toEqualTypeOf<number | undefined>();
    expectTypeOf<TemplateData['errors']>().toEqualTypeOf<string[]>();
    expectTypeOf<TemplateData['maxRating']>().toEqualTypeOf<number>();
    expectTypeOf<TemplateData['label']>().toEqualTypeOf<InputWidget<number, string>['label']>();
    expectTypeOf<TemplateData['path']>().toEqualTypeOf<InputWidget<number, string>['path']>();
  });

  it('gives a text to the filter callback for each value type', () => {
    expectTypeOf<RatingWidget['onFilter']>().parameters.toEqualTypeOf<[string]>();
    expectTypeOf<
      ReturnType<typeof useInputWidget<string[], RatingProps>>['onFilter']
    >().parameters.toEqualTypeOf<[string]>();
  });
});
