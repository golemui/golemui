import { describe, expectTypeOf, it } from 'vitest';
import type { AppDialog, AppDocument, AppPage } from './app-document';
import type {
  AppActionWidget,
  AppDisplayWidget,
  AppInputWidget,
  AppLayoutWidget,
  AppWidget,
} from './app-widget';
import type { FormPropStep } from './handler-steps';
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

  it('holds no `undefined` in a key of an object, so no optional key of the type `never`', () => {
    expectTypeOf<{ name: undefined }>().not.toExtend<JsonValue>();
    expectTypeOf<{ in: string[]; when?: never }>().not.toExtend<JsonValue>();
    expectTypeOf<{ name: string; title?: string }>().toExtend<JsonValue>();
  });

  it('is also the type of a value with expressions, because an expression is a text', () => {
    expectTypeOf<TemplateValue>().toEqualTypeOf<JsonValue>();
  });

  it('accepts a value with the type of a document, of a page, of a dialog or of a widget', () => {
    expectTypeOf<AppDocument>().toExtend<JsonValue>();
    expectTypeOf<AppPage>().toExtend<JsonValue>();
    expectTypeOf<AppDialog>().toExtend<JsonValue>();
    expectTypeOf<AppWidget>().toExtend<JsonValue>();
    expectTypeOf<AppInputWidget>().toExtend<JsonValue>();
    expectTypeOf<AppActionWidget>().toExtend<JsonValue>();
    expectTypeOf<AppDisplayWidget>().toExtend<JsonValue>();
    expectTypeOf<AppLayoutWidget>().toExtend<JsonValue>();
  });

  it('lets a step take a typed widget as its value', () => {
    const setRowTemplate = (template: AppLayoutWidget): FormPropStep => ({
      effect: 'formProp',
      uid: 'contacts',
      prop: 'template',
      value: template,
    });
    expectTypeOf(setRowTemplate).returns.toEqualTypeOf<FormPropStep>();
  });
});
