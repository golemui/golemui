import type { Validator } from '@golemui/core';
import { describe, expect, expectTypeOf, it } from 'vitest';
import type { InputWidgetAdapter } from './input-widget.adapter';

type RatingProps = { maxRating: number };
type LengthValidator = { required?: boolean; maxLength?: number };
type SchemaFunction = (value: unknown) => boolean;

type RatingAdapter = InputWidgetAdapter<number, RatingProps>;
type TextAdapter = InputWidgetAdapter<string, RatingProps, LengthValidator>;
type SchemaAdapter = InputWidgetAdapter<string, RatingProps, SchemaFunction>;

describe('the types of InputWidgetAdapter', () => {
  it('types the validator of templateData with the rule `required`', () => {
    expectTypeOf<RatingAdapter['templateData']['validator']>().toEqualTypeOf<
      Validator | undefined
    >();

    const templateData = {} as RatingAdapter['templateData'];
    expectTypeOf(templateData.validator?.required).toEqualTypeOf<boolean | undefined>();
    // @ts-expect-error the name of the rule is wrong
    expect(templateData.validator?.requried).toBeUndefined();
    // @ts-expect-error the default type has no other rule
    expect(templateData.validator?.maxLength).toBeUndefined();
  });

  it('types the validator with the third type argument', () => {
    expectTypeOf<TextAdapter['templateData']['validator']>().toEqualTypeOf<
      LengthValidator | undefined
    >();
    expectTypeOf<SchemaAdapter['templateData']['validator']>().toEqualTypeOf<
      SchemaFunction | undefined
    >();
  });

  it('gives a text to the filter callback for each value type', () => {
    expectTypeOf<RatingAdapter['onFilter']>().parameters.toEqualTypeOf<[string]>();
  });
});
