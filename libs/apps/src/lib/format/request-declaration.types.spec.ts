import { describe, expectTypeOf, it } from 'vitest';
import type { AppRequestDeclaration } from '../../index';
import type { AppRequest, AppRequestContext } from '../../runtime';
import type { JsonObject } from './json-value';

/** Gives the value back. The call checks the value against the type parameter. */
function accept<Value>(value: Value): Value {
  return value;
}

describe('the declaration of a request', () => {
  it('has exactly these keys, and needs none of them', () => {
    expectTypeOf<AppRequestDeclaration>().toEqualTypeOf<{
      description?: string;
      args?: object;
      result?: object;
      readOnly?: boolean;
      userGesture?: boolean;
      invalidates?: readonly string[];
      callers?: readonly ('user' | 'agent')[];
      run?: (...args: never[]) => unknown;
    }>();
  });

  it('accepts a schema whose type is an interface of another tool', () => {
    interface SchemaOfTool {
      type: 'object';
      properties?: { [name: string]: unknown };
    }
    const schema: SchemaOfTool = { type: 'object' };

    accept<AppRequestDeclaration>({ args: schema, result: schema });
  });

  it('accepts a declaration that is read-only', () => {
    const declaration = { callers: ['agent'], invalidates: ['orders.list'] } as const;

    accept<AppRequestDeclaration>(declaration);
  });

  it('rejects a key with another name', () => {
    // @ts-expect-error the key is `readOnly`
    accept<AppRequestDeclaration>({ readonly: true });
  });
});

describe('a request of a running app', () => {
  it('is a declaration', () => {
    expectTypeOf<AppRequest>().toExtend<AppRequestDeclaration>();
  });

  it('has each key of a declaration, and needs only `run`', () => {
    expectTypeOf<keyof AppRequest>().toEqualTypeOf<keyof AppRequestDeclaration>();
    expectTypeOf<Omit<AppRequest, 'run'>>().toEqualTypeOf<Omit<AppRequestDeclaration, 'run'>>();
    expectTypeOf<AppRequest['run']>().toEqualTypeOf<
      (args: JsonObject, context: AppRequestContext) => unknown
    >();
    // @ts-expect-error a runtime needs the code of the request
    accept<AppRequest>({ readOnly: true });
  });

  it('can get a key after the host created it', () => {
    const request: AppRequest = { run: () => null };

    request.readOnly = true;
    request.result = { type: 'null' };
  });

  it('gives the types of its args to the code of a host', () => {
    accept<AppRequest>({
      run(args, context) {
        expectTypeOf(args).toEqualTypeOf<JsonObject>();
        expectTypeOf(context).toEqualTypeOf<AppRequestContext>();
        return null;
      },
    });
  });
});
