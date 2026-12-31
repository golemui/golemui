import { describe, expectTypeOf, it } from 'vitest';
import type { applyOperations } from '../../operations';
import type { AppRequest } from '../../runtime';
import type { ValidateAppDocumentOptions, ValidatePageBodyOptions } from '../../validator';
import { validateAppDocument } from '../../validator';
import type { AppCatalog } from '../catalog/app-catalog';
import type { AppDocument } from '../format/app-document';
import type { AppRequestDeclaration } from '../format/request-declaration';
import type { AppResult } from '../issues/app-issue';

/** Gives the value back. The call checks the value against the type parameter. */
function accept<Value>(value: Value): Value {
  return value;
}

const catalog: AppCatalog = { note: { kind: 'display', events: [] } };

describe('the options of validateAppDocument', () => {
  it('have exactly these keys', () => {
    expectTypeOf<ValidateAppDocumentOptions>().toEqualTypeOf<{
      catalog: AppCatalog;
      allowedWidgets?: readonly string[];
      hostEvents?: {
        readonly [name: string]: {
          readonly events?: readonly string[];
          readonly description?: string;
        };
      };
      validators?: {
        readonly [type: string]: {
          readonly rules?: readonly string[];
          readonly regularExpressions?: readonly string[];
        };
      };
      requests?: { readonly [id: string]: AppRequestDeclaration };
      functions?: {
        readonly [name: string]: {
          readonly description?: string;
          readonly args?: readonly {
            readonly name: string;
            readonly schema: object;
            readonly optional?: boolean;
          }[];
        };
      };
      imageOrigins?: readonly string[];
      scopeRoots?: never;
    }>();
  });

  it('need a catalog', () => {
    // @ts-expect-error `catalog` is required
    accept<ValidateAppDocumentOptions>({ requests: {} });
  });

  it('accept the options of validatePageBody that have no `scopeRoots`', () => {
    const options: Omit<ValidatePageBodyOptions, 'scopeRoots'> = {
      catalog,
      validators: { string: {} },
      functions: { today: {} },
    };

    accept<ValidateAppDocumentOptions>(options);
  });

  it('do not accept the options of validatePageBody, because of `scopeRoots`', () => {
    const options: ValidatePageBodyOptions = { catalog, scopeRoots: ['meta'] };

    // @ts-expect-error `validateAppDocument` throws for `scopeRoots`
    accept<ValidateAppDocumentOptions>(options);
  });

  it('do not accept `scopeRoots`', () => {
    // @ts-expect-error `scopeRoots` is an option of `validatePageBody` only
    accept<ValidateAppDocumentOptions>({ catalog, scopeRoots: ['meta'] });
  });

  it('accept as `args` a schema whose type is an interface of another tool', () => {
    interface InputSchemaOfTool {
      type: 'object';
      properties?: { [name: string]: unknown };
      required?: string[];
    }
    const schema: InputSchemaOfTool = { type: 'object', required: ['id'] };

    accept<ValidateAppDocumentOptions>({
      catalog,
      requests: { 'customers.get': { args: schema } },
    });
  });

  it('accept a list of image origins that is read-only', () => {
    const imageOrigins = ['https://cdn.example.com'] as const;

    accept<ValidateAppDocumentOptions>({ catalog, imageOrigins });
    accept<ValidatePageBodyOptions>({ catalog, imageOrigins });
  });

  it('accept requests and validator types that are read-only', () => {
    const requests = {
      'customers.list': {},
      'customers.get': { args: { type: 'object', required: ['id'] } },
    } as const;
    const validators = { string: {}, custom: { rules: ['vat'] } } as const;

    accept<ValidateAppDocumentOptions>({ catalog, requests, validators });
  });

  it('reject `args` that are no object', () => {
    accept<ValidateAppDocumentOptions>({
      catalog,
      // @ts-expect-error the schema of the args is an object
      requests: { 'customers.get': { args: 'id' } },
    });
  });

  it('reject the rules of a validator type that are no list', () => {
    accept<ValidateAppDocumentOptions>({
      catalog,
      // @ts-expect-error `rules` is a list of names
      validators: { custom: { rules: 'vat' } },
    });
  });
});

describe('the requests of a running app', () => {
  it('are an option of the validator and of `applyOperations` too', () => {
    const requests: { [id: string]: AppRequest } = {
      'customers.get': {
        description: 'One customer.',
        readOnly: true,
        args: { type: 'object' },
        result: { type: 'object' },
        run: ({ id }, { signal }) => fetch(`/customers/${id}`, { signal }),
      },
    };

    accept<ValidateAppDocumentOptions>({ catalog, requests });
    accept<Parameters<typeof applyOperations>[2]>({ catalog, requests });
  });
});

describe('the function validateAppDocument', () => {
  it('takes a value of every type as the document, and the options', () => {
    expectTypeOf(validateAppDocument).parameters.toEqualTypeOf<
      [document: unknown, options: ValidateAppDocumentOptions]
    >();
  });

  it('gives the result type with an app document', () => {
    expectTypeOf(validateAppDocument).returns.toEqualTypeOf<AppResult<AppDocument>>();
  });
});
