import { describe, expectTypeOf, it } from 'vitest';
import type { JsonValue, TemplateValue } from './json-value';

describe('a JSON value', () => {
  it('is null, a boolean, a number, a text, a list or an object of JSON values', () => {
    expectTypeOf<null>().toExtend<JsonValue>();
    expectTypeOf<boolean>().toExtend<JsonValue>();
    expectTypeOf<number>().toExtend<JsonValue>();
    expectTypeOf<string>().toExtend<JsonValue>();
    expectTypeOf<JsonValue[]>().toExtend<JsonValue>();
    expectTypeOf<{ [key: string]: JsonValue }>().toExtend<JsonValue>();
    expectTypeOf<{ name: string; tags: string[]; address: { city: null } }>().toExtend<JsonValue>();
  });

  it('is not `undefined`, a function, a date or a symbol', () => {
    expectTypeOf<undefined>().not.toExtend<JsonValue>();
    expectTypeOf<() => number>().not.toExtend<JsonValue>();
    expectTypeOf<Date>().not.toExtend<JsonValue>();
    expectTypeOf<symbol>().not.toExtend<JsonValue>();
    expectTypeOf<{ run: () => void }>().not.toExtend<JsonValue>();
    expectTypeOf<[undefined]>().not.toExtend<JsonValue>();
  });

  it('is also the type of a value with expressions, because an expression is a text', () => {
    expectTypeOf<TemplateValue>().toEqualTypeOf<JsonValue>();
  });
});
