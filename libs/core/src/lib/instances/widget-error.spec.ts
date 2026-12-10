import { describe, expect, it } from 'vitest';
import { ExpressionRejectedError } from '../utils/justin';
import {
  FailedField,
  failureOfConditions,
  failureOfValues,
  NO_WIDGET_ERRORS,
  validatorErrorOf,
  type WidgetError,
  widgetErrorOf,
  widgetErrorsOf,
} from './widget-error';

/**
 * The values of the error of one widget, and when two computations give the same object.
 *
 * Run: npx vitest run --config libs/core/vite.config.ts src/lib/instances/widget-error.spec.ts
 */

const rejected = new ExpressionRejectedError({
  code: 'EXPRESSION_TOO_MANY_STEPS',
  expression: '$form.list.map(x => x)',
  message: 'too many steps',
  failsIn: 'strict-policy',
});

describe('failureOfConditions', () => {
  it('gives code 11 with the message of the thrown value and the name of the condition', () => {
    const thrown = new FailedField('include.when', new TypeError('no user'));

    expect(failureOfConditions(thrown, undefined)).toEqual({
      code: 11,
      message: '[11] no user',
      field: 'include.when',
    });
  });

  it('gives code 50 for a rejected expression', () => {
    const thrown = new FailedField('disabled.when', rejected);

    expect(failureOfConditions(thrown, undefined)).toEqual({
      code: 50,
      message: `[50] ${rejected.message}`,
      field: 'disabled.when',
    });
  });

  it('gives code 11 also for a thrown value with a code of its own', () => {
    const thrown = new FailedField('include.when', { code: 77, message: 'no stock' });

    expect(failureOfConditions(thrown, undefined)).toMatchObject({
      code: 11,
      message: '[11] no stock',
    });
  });

  it('gives no field for a thrown value without the name of a condition', () => {
    expect(failureOfConditions(new Error('boom'), undefined)).toEqual({
      code: 11,
      message: '[11] boom',
      field: undefined,
    });
  });

  it('gives the failure of before when the values are the same', () => {
    const before = failureOfConditions(
      new FailedField('include.when', new Error('boom')),
      undefined,
    );

    expect(failureOfConditions(new FailedField('include.when', new Error('boom')), before)).toBe(
      before,
    );
  });

  it.each([
    ['another message', new FailedField('include.when', new Error('other'))],
    ['another condition', new FailedField('exclude.when', new Error('boom'))],
    ['another code', new FailedField('include.when', rejected)],
  ])('gives a new failure for %s', (_name, thrown) => {
    const before = failureOfConditions(
      new FailedField('include.when', new Error('boom')),
      undefined,
    );

    expect(failureOfConditions(thrown, before)).not.toBe(before);
  });
});

describe('failureOfValues', () => {
  it('gives the code of the thrown value when that is a number', () => {
    const thrown = new FailedField('props.text', { code: 77, message: 'no stock' });

    expect(failureOfValues(thrown)).toEqual({
      code: 77,
      message: '[77] no stock',
      field: 'props.text',
    });
  });

  it('gives code 50 for a rejected expression', () => {
    expect(failureOfValues(new FailedField('label', rejected))).toEqual({
      code: 50,
      message: `[50] ${rejected.message}`,
      field: 'label',
    });
  });

  it.each([
    ['an Error without a code', new Error('boom'), '[12] boom'],
    ['a code that is a text', { code: 'ENOENT', message: 'no file' }, '[12] no file'],
    ['a text', 'boom', '[12] boom'],
    ['null', null, '[12] null'],
    ['undefined', undefined, '[12] undefined'],
  ])('gives code 12 for %s', (_name, cause, message) => {
    expect(failureOfValues(new FailedField('validator', cause))).toEqual({
      code: 12,
      message,
      field: 'validator',
    });
  });

  it('gives no field for a thrown value without the name of a value', () => {
    expect(failureOfValues(new Error('boom'))).toEqual({
      code: 12,
      message: '[12] boom',
      field: undefined,
    });
  });
});

describe('widgetErrorOf', () => {
  const failure = { code: 40, message: '[40] no name', field: 'props.text' };

  it('gives the values of the failure, and says if the widget has a result of before', () => {
    expect(widgetErrorOf(failure, false, undefined)).toEqual({
      code: 40,
      message: '[40] no name',
      field: 'props.text',
      hasGoodUpdate: false,
    });
  });

  it('gives the error of before when the four values are the same', () => {
    const before = widgetErrorOf(failure, true, undefined);

    expect(widgetErrorOf({ ...failure }, true, before)).toBe(before);
  });

  it.each([
    ['another code', { ...failure, code: 12 }, true],
    ['another message', { ...failure, message: '[40] no city' }, true],
    ['another field', { ...failure, field: 'label' }, true],
    ['another result of before', failure, false],
  ])('gives a new error for %s', (_name, nextFailure, hasGoodUpdate) => {
    const before = widgetErrorOf(failure, true, undefined);

    expect(widgetErrorOf(nextFailure, hasGoodUpdate, before)).not.toBe(before);
  });
});

describe('validatorErrorOf', () => {
  it('gives code 60 with the path and the cause for an input whose validator threw', () => {
    expect(validatorErrorOf('iban', { iban: 'no rule' }, undefined)).toEqual({
      code: 60,
      message: '[60] The validator of input "iban" failed: no rule',
      field: 'validator',
      hasGoodUpdate: true,
    });
  });

  it('gives the error of before when the cause is the same', () => {
    const before = validatorErrorOf('iban', { iban: 'no rule' }, undefined);

    expect(validatorErrorOf('iban', { iban: 'no rule' }, before)).toBe(before);
    expect(validatorErrorOf('iban', { iban: 'other' }, before)).not.toBe(before);
  });

  it.each([
    ['a widget that is no input', undefined, { iban: 'no rule' }],
    ['a path whose validator did not throw', 'city', { iban: 'no rule' }],
    ['a path with the name of a function that every object has', 'toString', {}],
  ])('gives no error for %s', (_name, path, causes) => {
    expect(validatorErrorOf(path, causes, undefined)).toBeUndefined();
  });
});

describe('widgetErrorsOf', () => {
  const title: WidgetError = { code: 40, message: '[40] a', field: 'label', hasGoodUpdate: true };
  const note: WidgetError = { code: 12, message: '[12] b', field: 'label', hasGoodUpdate: false };

  it('gives the one object of a form without an error when it collected none', () => {
    expect(widgetErrorsOf(undefined, { title })).toBe(NO_WIDGET_ERRORS);
    expect(Object.isFrozen(NO_WIDGET_ERRORS)).toBe(true);
    expect(NO_WIDGET_ERRORS).toEqual({});
  });

  it('gives the errors of before when the uids, their order and the objects are the same', () => {
    const before = { title, note };

    expect(widgetErrorsOf({ title, note }, before)).toBe(before);
  });

  it.each([
    ['one error more', { title, note }, { title }],
    ['one error less', { title }, { title, note }],
    ['another uid', { other: title }, { title }],
    ['another order', { note, title }, { title, note }],
    ['another object for a uid', { title: { ...title } }, { title }],
    ['another object for one of two uids', { title, note: { ...note } }, { title, note }],
  ])('gives the collected errors for %s', (_name, collected, before) => {
    expect(widgetErrorsOf(collected, before)).toBe(collected);
  });
});
