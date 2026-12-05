import { describe, expect, it } from 'vitest';
import { type ExpressionFunctions } from '../../shared';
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
