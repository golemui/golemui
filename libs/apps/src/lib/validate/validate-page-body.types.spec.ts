import { describe, expectTypeOf, it } from 'vitest';
import type {
  AppPageBody,
  ValidateAppDocumentOptions,
  ValidatePageBodyOptions,
} from '../../validator';
import { validatePageBody } from '../../validator';
import type { AppCatalog } from '../catalog/app-catalog';
import type { AppStates } from '../format/app-document';
import type { AppWidget } from '../format/app-widget';
import type { AppResult } from '../issues/app-issue';

/** Gives the value back. The call checks the value against the type parameter. */
function accept<Value>(value: Value): Value {
  return value;
}

const catalog: AppCatalog = { note: { kind: 'display', events: [] } };

describe('the type of a page body', () => {
  it('has the widgets, and the states as an optional key', () => {
    expectTypeOf<AppPageBody>().toEqualTypeOf<{ states?: AppStates; body: AppWidget[] }>();
  });

  it('rejects a page body with no widgets', () => {
    // @ts-expect-error `body` is required
    accept<AppPageBody>({ states: {} });
  });
});

describe('the options of validatePageBody', () => {
  it('have exactly these keys', () => {
    expectTypeOf<ValidatePageBodyOptions>().toEqualTypeOf<{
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
      scopeRoots?: readonly string[];
      requests?: never;
    }>();
  });

  it('need a catalog', () => {
    // @ts-expect-error `catalog` is required
    accept<ValidatePageBodyOptions>({ allowedWidgets: ['note'] });
  });

  it('accept the options of validateAppDocument that have no `requests`', () => {
    const options: Omit<ValidateAppDocumentOptions, 'requests'> = {
      catalog,
      validators: { string: {} },
      functions: { today: {} },
    };

    accept<ValidatePageBodyOptions>(options);
  });

  it('do not accept the options of validateAppDocument, because of `requests`', () => {
    const options: ValidateAppDocumentOptions = { catalog, requests: { 'customers.list': {} } };

    // @ts-expect-error `validatePageBody` throws for `requests`
    accept<ValidatePageBodyOptions>(options);
  });

  it('do not accept `requests`', () => {
    // @ts-expect-error `requests` is an option of `validateAppDocument` only
    accept<ValidatePageBodyOptions>({ catalog, requests: {} });
  });

  it('accept a list of types and host events that are read-only', () => {
    const allowedWidgets = ['note'] as const;
    const hostEvents = { saveStarted: {}, countriesNeeded: { events: ['load'] } } as const;

    accept<ValidatePageBodyOptions>({ catalog, allowedWidgets, hostEvents });
  });

  it('reject a host event that is no object', () => {
    accept<ValidatePageBodyOptions>({
      catalog,
      // @ts-expect-error a host event is an object
      hostEvents: { saveStarted: true },
    });
  });

  it('reject a list of widget events that is one text', () => {
    accept<ValidatePageBodyOptions>({
      catalog,
      hostEvents: {
        // @ts-expect-error `events` is a list of texts
        countriesNeeded: { events: 'load' },
      },
    });
  });

  it('reject an option with another name', () => {
    accept<ValidatePageBodyOptions>({
      catalog,
      // @ts-expect-error the name of the option is `hostEvents`
      hostEvent: {},
    });
  });
});

describe('the type of validatePageBody', () => {
  it('takes any value and the options, and gives a result with a page body', () => {
    expectTypeOf(validatePageBody).toEqualTypeOf<
      (pageBody: unknown, options: ValidatePageBodyOptions) => AppResult<AppPageBody>
    >();
  });

  it('gives the page body only in a result that is ok', () => {
    const result = validatePageBody({ body: [] }, { catalog });

    if (result.ok) {
      expectTypeOf(result.value).toEqualTypeOf<AppPageBody>();
    } else {
      // @ts-expect-error a result that is not ok has no value
      accept(result.value);
    }
  });
});
