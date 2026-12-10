import { type StandardSchemaV1 } from '@standard-schema/spec';
import { BehaviorSubject } from 'rxjs';
import { describe, expect, it } from 'vitest';
import { type ValidatorFn } from '../form-validator';
import { identityTranslator } from '../i18n';
import { type Action } from './actions';
import { createInitialState, type State } from './model';
import { reducer } from './reducer';
import {
  createWidgetViewModelReader,
  widgetViewModel,
  widgetViewModel$,
  type WidgetViewModel,
} from './view-model';

/**
 * The error of a widget in its view model. The states come from the real reducer.
 *
 * Run: npx vitest run --config libs/core/vite.config.ts src/lib/store/view-model.widget-error.spec.ts
 */

const acceptEverything: ValidatorFn<unknown> = (): StandardSchemaV1 => ({
  '~standard': { version: 1, vendor: 'view-model-error-spec', validate: (value) => ({ value }) },
});

const reduce = reducer({
  validators: acceptEverything,
  validateOn: 'eager',
  localization: identityTranslator('en-US'),
  functions: {},
});

const drive = (actions: Action[], from: State = createInitialState('en-US')): State =>
  actions.reduce((state, action) => reduce(state, action), from);

const init = (form: unknown[]): Action => ({
  type: 'INITIALIZE',
  payload: { formName: 'view-model-error-form', formDef: { form } },
});

const setData = (data: Record<string, unknown>): Action => ({
  type: 'SET_DATA',
  payload: { data },
});

const heading = (uid: string, text: string) => ({
  uid,
  kind: 'display',
  type: 'heading',
  props: { text },
});

/** `title` reads `$form.user.name`, and `note` reads no data. */
const form = [heading('title', 'Hello {{ $form.user.name }}'), heading('note', 'A note')];

const noNameMessage =
  "[40] Failed to evaluate '{{$form.user.name}}': Cannot read properties of undefined (reading 'name')";

describe('the error of a widget in its view model', () => {
  it('is undefined for a widget without an error', () => {
    const state = drive([init(form), setData({ user: { name: 'Ada' } })]);

    expect(widgetViewModel(state, 'title').widgetError).toBeUndefined();
    expect(widgetViewModel(state, 'unknown').widgetError).toBeUndefined();
  });

  it('is undefined for a uid that the tree does not have, while another widget has an error', () => {
    const computed = drive([init(form), setData({ user: { name: 'Ada' } })]);
    const failed = drive([setData({})], computed);

    expect(widgetViewModel(failed, 'title').widgetError).toMatchObject({ code: 40 });
    expect(widgetViewModel(failed, 'unknown').widgetError).toBeUndefined();
    expect(widgetViewModel(failed, 'unknown').widget).toBeUndefined();
  });

  it('is the error of the report, next to the widget of the last computation without an error', () => {
    const computed = drive([init(form), setData({ user: { name: 'Ada' } })]);
    const failed = drive([setData({})], computed);

    const viewModel = widgetViewModel(failed, 'title');

    expect(viewModel.widgetError).toEqual({
      code: 40,
      message: noNameMessage,
      field: 'props.text',
      hasGoodUpdate: true,
    });
    expect(viewModel.widgetError).toBe(failed.instances.errors['title']);
    expect(viewModel.widget).toBe(widgetViewModel(computed, 'title').widget);
    expect(viewModel.widget).toMatchObject({ props: { text: 'Hello Ada' } });
  });

  it('has no widget when the widget was never computed without an error', () => {
    const failed = drive([init(form), setData({})]);

    const viewModel = widgetViewModel(failed, 'title');

    expect(viewModel.widget).toBeUndefined();
    expect(viewModel.hidden).toBe(false);
    expect(viewModel.widgetError).toMatchObject({ code: 40, hasGoodUpdate: false });
    expect(widgetViewModel(failed, 'note').widgetError).toBeUndefined();
  });

  it('is the error of a widget of a repeater row, by the uid with the row index', () => {
    const rows = {
      uid: 'users',
      kind: 'input',
      type: 'repeater',
      path: 'users',
      props: {
        template: {
          uid: 'usersRow',
          kind: 'layout',
          type: 'flex',
          children: [heading('greeting', 'Hello {{ $item.profile.name }}')],
        },
      },
    };
    const state = drive([init([rows]), setData({ users: [{ profile: { name: 'Ada' } }, {}] })]);

    expect(widgetViewModel(state, 'greeting[0]').widgetError).toBeUndefined();
    expect(widgetViewModel(state, 'greeting[1]').widgetError).toMatchObject({
      code: 40,
      field: 'props.text',
      hasGoodUpdate: false,
    });
  });
});

describe('the view model object of a widget with an error', () => {
  it('stays the same object while the error and the widget are the same', () => {
    const readViewModel = createWidgetViewModelReader();
    const failed = drive([init(form), setData({})]);
    const first = readViewModel(failed, 'title');

    const failedAgain = drive([setData({ other: 1 })], failed);

    expect(first.widgetError).toMatchObject({ code: 40 });
    expect(failedAgain).not.toBe(failed);
    expect(readViewModel(failedAgain, 'title')).toBe(first);
  });

  it('is a new object when the error appears, changes and is gone', () => {
    const readViewModel = createWidgetViewModelReader();
    const deep = [heading('title', 'Hello {{ $form.a.b.c }}')];
    const computed = drive([init(deep), setData({ a: { b: { c: 'Ada' } } })]);
    const withoutError = readViewModel(computed, 'title');

    const failed = drive([setData({})], computed);
    const withError = readViewModel(failed, 'title');
    const failedAtOtherPlace = drive([setData({ a: {} })], failed);
    const withOtherError = readViewModel(failedAtOtherPlace, 'title');
    const computedAgain = drive([setData({ a: { b: { c: 'Ada' } } })], failedAtOtherPlace);
    const withoutErrorAgain = readViewModel(computedAgain, 'title');

    expect(withError).not.toBe(withoutError);
    expect(withError.widgetError?.message).toContain("(reading 'b')");
    expect(withOtherError).not.toBe(withError);
    expect(withOtherError.widgetError?.message).toContain("(reading 'c')");
    expect(withoutErrorAgain).not.toBe(withOtherError);
    expect(withoutErrorAgain.widgetError).toBeUndefined();
  });

  it('does not change the view model of another widget', () => {
    const readViewModel = createWidgetViewModelReader();
    const computed = drive([init(form), setData({ user: { name: 'Ada' } })]);
    const note = readViewModel(computed, 'note');

    const failed = drive([setData({})], computed);

    expect(readViewModel(failed, 'title').widgetError).toMatchObject({ code: 40 });
    expect(readViewModel(failed, 'note')).toBe(note);
  });

  it('gives a subscriber a new view model when the error appears', () => {
    const computed = drive([init(form), setData({ user: { name: 'Ada' } })]);
    const state$ = new BehaviorSubject<State>(computed);
    const emitted: WidgetViewModel[] = [];
    const subscription = state$.pipe(widgetViewModel$('title')).subscribe((viewModel) => {
      emitted.push(viewModel);
    });

    const failed = drive([setData({})], computed);
    state$.next(failed);
    state$.next(drive([setData({ other: 1 })], failed));
    subscription.unsubscribe();

    expect(emitted.map((viewModel) => viewModel.widgetError?.code)).toEqual([undefined, 40]);
  });
});
