import { describe, expect, it } from 'vitest';
import { hasWidgetErrorThatBlocksSubmit, withValidatorErrors } from './errors-of-tree';
import { NO_WIDGET_ERRORS, type WidgetError } from './widget-error';
import { type WidgetInstance, type WidgetInstanceTree } from './widget-instance';

/**
 * The errors of a tree after a validation, and the rule for a submit. The trees are built by hand,
 * because both functions read only the uid, the path, the flags and the error of an instance.
 *
 * Run: npx vitest run --config libs/core/vite.config.ts src/lib/instances/errors-of-tree.spec.ts
 */

type InstanceParts = Partial<
  Pick<WidgetInstance, 'path' | 'flags' | 'error' | 'children' | 'rows'>
>;

const instance = (uid: string, parts: InstanceParts = {}): WidgetInstance =>
  ({
    uid,
    path: undefined,
    flags: undefined,
    error: undefined,
    children: [],
    rows: [],
    ...parts,
  }) as WidgetInstance;

const hidden = { hidden: true };

const failedValue = (hasGoodUpdate: boolean): WidgetError => ({
  code: 40,
  message: '[40] no name',
  field: 'label',
  hasGoodUpdate,
});

const treeOf = (children: WidgetInstance[], errors = NO_WIDGET_ERRORS): WidgetInstanceTree => ({
  root: instance('#0', { children }),
  errors,
});

const validatorError = (path: string, cause: string): WidgetError => ({
  code: 60,
  message: `[60] The validator of input "${path}" failed: ${cause}`,
  field: 'validator',
  hasGoodUpdate: true,
});

describe('withValidatorErrors', () => {
  it('gives the tree itself when no validator threw and the tree has no error', () => {
    const tree = treeOf([instance('iban', { path: 'iban' })]);

    expect(withValidatorErrors(tree, {})).toBe(tree);
  });

  it('adds the error of an input whose validator threw, and keeps the instances', () => {
    const tree = treeOf([instance('city', { path: 'city' }), instance('iban', { path: 'iban' })]);

    const next = withValidatorErrors(tree, { iban: 'no rule' });

    expect(next.errors).toEqual({ iban: validatorError('iban', 'no rule') });
    expect(next.root).toBe(tree.root);
  });

  it('gives the tree itself when the same validators threw with the same messages', () => {
    const tree = withValidatorErrors(treeOf([instance('iban', { path: 'iban' })]), {
      iban: 'no rule',
    });

    expect(withValidatorErrors(tree, { iban: 'no rule' })).toBe(tree);
  });

  it('removes the error when the validator works again', () => {
    const tree = withValidatorErrors(treeOf([instance('iban', { path: 'iban' })]), {
      iban: 'no rule',
    });

    expect(withValidatorErrors(tree, {}).errors).toBe(NO_WIDGET_ERRORS);
  });

  it('gives each input of one path the error of that path', () => {
    const tree = treeOf([
      instance('first', { path: 'iban' }),
      instance('second', { path: 'iban' }),
    ]);

    expect(Object.keys(withValidatorErrors(tree, { iban: 'no rule' }).errors)).toEqual([
      'first',
      'second',
    ]);
  });

  it('keeps the error of a condition or of a value of the input, which comes first', () => {
    const error = failedValue(true);
    const tree = treeOf([instance('iban', { path: 'iban', error })], { iban: error });

    expect(withValidatorErrors(tree, { iban: 'no rule' })).toBe(tree);
  });

  it('gives a hidden input no error of its validator', () => {
    const tree = treeOf([instance('iban', { path: 'iban', flags: hidden })]);

    expect(withValidatorErrors(tree, { iban: 'no rule' })).toBe(tree);
  });

  it('keeps the errors in the order of the document, also for rows', () => {
    const error = failedValue(false);
    const rows = [
      instance('row[0]', { children: [instance('name[0]', { path: 'users.0.name' })] }),
    ];
    const tree = treeOf(
      [
        instance('users', { path: 'users', rows }),
        instance('title', { error }),
        instance('iban', { path: 'iban' }),
      ],
      { title: error },
    );

    const next = withValidatorErrors(tree, { iban: 'no rule', 'users.0.name': 'no name rule' });

    expect(Object.keys(next.errors)).toEqual(['name[0]', 'title', 'iban']);
    expect(next.errors['title']).toBe(error);
  });

  it('gives the tree without a root itself', () => {
    const tree: WidgetInstanceTree = { root: undefined, errors: NO_WIDGET_ERRORS };

    expect(withValidatorErrors(tree, { iban: 'no rule' })).toBe(tree);
  });
});

describe('hasWidgetErrorThatBlocksSubmit', () => {
  const blocks = (children: WidgetInstance[], errors: Record<string, WidgetError>): boolean =>
    hasWidgetErrorThatBlocksSubmit(treeOf(children, errors));

  it('is false for a tree without an error', () => {
    expect(hasWidgetErrorThatBlocksSubmit(treeOf([instance('iban', { path: 'iban' })]))).toBe(
      false,
    );
  });

  it('is true for an input without a result of before', () => {
    const error = failedValue(false);

    expect(blocks([instance('iban', { path: 'iban', error })], { iban: error })).toBe(true);
  });

  it('is false for an input that keeps its result of before', () => {
    const error = failedValue(true);

    expect(blocks([instance('iban', { path: 'iban', error })], { iban: error })).toBe(false);
  });

  it('checks the actual failed input even if a later instance shadows its report key', () => {
    const error = failedValue(false);
    const kept = failedValue(true);
    expect(
      blocks([instance('a-b[0]', { path: 'a', error }), instance('a-b[0]', { error: kept })], {
        'a-b[0]': kept,
      }),
    ).toBe(true);
  });

  it('is false for a widget without a path and without a widget below it', () => {
    const error = failedValue(false);

    expect(blocks([instance('title', { error })], { title: error })).toBe(false);
  });

  it('is true for a widget with a visible input below it, at any depth', () => {
    const error = failedValue(false);
    const inner = instance('inner', { children: [instance('iban', { path: 'iban' })] });

    expect(blocks([instance('outer', { error, children: [inner] })], { outer: error })).toBe(true);
  });

  it('is true for a widget with a visible input in one of its rows', () => {
    const error = failedValue(false);
    const rows = [
      instance('row[0]', { children: [instance('name[0]', { path: 'users.0.name' })] }),
    ];

    expect(blocks([instance('list', { error, rows })], { list: error })).toBe(true);
  });

  it('is false for a widget whose inputs below it are all hidden', () => {
    const error = failedValue(false);
    const children = [instance('iban', { path: 'iban', flags: hidden })];

    expect(blocks([instance('section', { error, children })], { section: error })).toBe(false);
  });

  it('is false for an error with a uid that the tree does not have', () => {
    expect(blocks([instance('iban', { path: 'iban' })], { gone: failedValue(false) })).toBe(false);
  });

  it('is true for an input without a result that is below a widget that keeps its result', () => {
    const kept = failedValue(true);
    const error = failedValue(false);
    const children = [instance('iban', { path: 'iban', error })];

    expect(
      blocks([instance('section', { error: kept, children })], { section: kept, iban: error }),
    ).toBe(true);
  });

  it('is true for an input without a result that comes after a widget without a result that holds no input', () => {
    const error = failedValue(false);
    const title = instance('title', { error, children: [instance('note')] });
    const iban = instance('iban', { path: 'iban', error });

    expect(blocks([title, iban], { title: error, iban: error })).toBe(true);
  });

  it('is true for an input without a result in a row of a repeater that has no error', () => {
    const error = failedValue(false);
    const rows = [
      instance('row[0]', { children: [instance('name[0]', { path: 'users.0.name' })] }),
      instance('row[1]', { children: [instance('name[1]', { path: 'users.1.name', error })] }),
    ];

    expect(blocks([instance('list', { rows })], { 'name[1]': error })).toBe(true);
  });

  it('is false when every widget without a result holds no visible input', () => {
    const error = failedValue(false);
    const title = instance('title', { error });
    const section = instance('section', {
      error,
      children: [instance('iban', { path: 'iban', flags: hidden })],
    });

    expect(
      blocks([title, section, instance('city', { path: 'city' })], {
        title: error,
        section: error,
      }),
    ).toBe(false);
  });

  it('is false for rows whose inputs all have a result, next to a widget without a result', () => {
    const error = failedValue(false);
    const rows = [
      instance('row[0]', { children: [instance('name[0]', { path: 'users.0.name' })] }),
    ];

    expect(
      blocks([instance('title', { error }), instance('list', { rows })], { title: error }),
    ).toBe(false);
  });
});
