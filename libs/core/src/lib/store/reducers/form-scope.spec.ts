import { describe, expect, it } from 'vitest';
import { type ExpressionFunctions } from '../../shared';
import { SCOPE_ROOTS } from '../../utils/check-expression';
import { type ValidationVariables } from '../../utils/form';
import { createInitialState, type State } from '../model';
import { formExpressionScope } from './form-scope';

/**
 * Run: npx vitest run --config libs/core/vite.config.ts src/lib/store/reducers/form-scope.spec.ts
 */

const variables: ValidationVariables = { $errors: {}, $formIsInvalid: false };

const functions: ExpressionFunctions = { double: (value: number) => value * 2 };

const stateWithMeta = (meta: Record<string, any>): State => ({
  ...createInitialState('en-US'),
  data: { name: 'Ada' },
  meta,
});

describe('formExpressionScope', () => {
  it('adds no key without names', () => {
    const scope = formExpressionScope(stateWithMeta({ user: {} }), variables, functions);

    expect(Object.keys(scope)).toEqual([
      '$form',
      '$meta',
      '$errors',
      '$formIsInvalid',
      '$log',
      '$item',
      '$index',
      '$fn',
    ]);
  });

  // The check of metaScopeRoots refuses the names of SCOPE_ROOTS. A scope value of core that
  // SCOPE_ROOTS does not have would replace the value of a configured name with no error.
  it('gives the scope values that the expression check knows, and no other', () => {
    const scope = formExpressionScope(stateWithMeta({}), variables, functions);

    expect(new Set(Object.keys(scope))).toEqual(new Set(SCOPE_ROOTS));
  });

  it('gives a configured name the same object as the key of meta', () => {
    const sources = { customer: { status: 'ready' } };
    const scope = formExpressionScope(stateWithMeta({ sources }), variables, functions, [
      'sources',
      'route',
    ]);

    expect(scope['$sources']).toBe(sources);
    expect(scope['$route']).toBeUndefined();
    expect(Object.prototype.hasOwnProperty.call(scope, '$route')).toBe(true);
  });

  it('gives undefined for a key that meta has only through its prototype', () => {
    const meta = Object.create({ inherited: 1 }) as Record<string, any>;
    const scope = formExpressionScope(stateWithMeta(meta), variables, functions, [
      'inherited',
      'toString',
    ]);

    expect(scope['$inherited']).toBeUndefined();
    expect(scope['$toString']).toBeUndefined();
  });

  it('keeps the scope values of core when a name has the name of one', () => {
    // The function itself does not check the list.
    const state = stateWithMeta({ fn: 'meta fn', form: 'meta form' });
    const scope = formExpressionScope(state, variables, functions, ['fn', 'form']);

    expect(scope['$fn']).toBe(functions);
    expect(scope['$form']).toBe(state.data);
  });
});
