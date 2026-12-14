import { describe, expectTypeOf, it } from 'vitest';
import {
  appReferencePrefixes,
  type AppReferencePrefix,
  type AppStateReference,
  type DialogReference,
  type HandlerReference,
  type PageReference,
  type RequestReference,
  type SourceReference,
} from './references';

describe('reference types', () => {
  it('accepts a text that starts with the prefix of its collection', () => {
    expectTypeOf<'pages.customers'>().toExtend<PageReference>();
    expectTypeOf<'dialogs.confirmDelete'>().toExtend<DialogReference>();
    expectTypeOf<'sources.customer'>().toExtend<SourceReference>();
    expectTypeOf<'handlers.saveCustomer'>().toExtend<HandlerReference>();
    expectTypeOf<'requests.customers.update'>().toExtend<RequestReference>();
    expectTypeOf<'app.lastSaved'>().toExtend<AppStateReference>();
  });

  it('rejects a name with no prefix', () => {
    expectTypeOf<'customers'>().not.toExtend<PageReference>();
    expectTypeOf<'confirmDelete'>().not.toExtend<DialogReference>();
    expectTypeOf<'customer'>().not.toExtend<SourceReference>();
    expectTypeOf<'saveCustomer'>().not.toExtend<HandlerReference>();
    expectTypeOf<'customers.update'>().not.toExtend<RequestReference>();
    expectTypeOf<'lastSaved'>().not.toExtend<AppStateReference>();
  });

  it('rejects the prefix of another collection', () => {
    expectTypeOf<'dialogs.customers'>().not.toExtend<PageReference>();
    expectTypeOf<'pages.confirmDelete'>().not.toExtend<DialogReference>();
    expectTypeOf<'handlers.customer'>().not.toExtend<SourceReference>();
    expectTypeOf<'sources.saveCustomer'>().not.toExtend<HandlerReference>();
    expectTypeOf<'sources.customers'>().not.toExtend<RequestReference>();
    expectTypeOf<'pages.lastSaved'>().not.toExtend<AppStateReference>();
  });

  it('rejects a scope root of an expression', () => {
    expectTypeOf<'$sources.customer'>().not.toExtend<SourceReference>();
    expectTypeOf<'$app.lastSaved'>().not.toExtend<AppStateReference>();
  });

  it('rejects a text that is not a literal', () => {
    expectTypeOf<string>().not.toExtend<PageReference>();
  });

  it('lists the six prefixes in the type of the constant', () => {
    expectTypeOf(appReferencePrefixes).toEqualTypeOf<
      readonly ['pages', 'dialogs', 'sources', 'handlers', 'requests', 'app']
    >();
    expectTypeOf<AppReferencePrefix>().toEqualTypeOf<
      'pages' | 'dialogs' | 'sources' | 'handlers' | 'requests' | 'app'
    >();
  });
});
