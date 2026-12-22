import { type Observable } from 'rxjs';
import { describe, expect, expectTypeOf, it } from 'vitest';
import {
  formEventNames,
  widgetErrors,
  type ControlTemplateData,
  type FormWidget,
  type InputWidget,
  type State,
  type Uid,
  type Validator,
  type WidgetError,
  type WidgetErrors,
  type WidgetViewModel,
} from './index';
import {
  createWidgetErrorLogger,
  createWidgetErrorSource,
  noWidgetErrorSource,
  type WidgetErrorSource,
} from './internals';

// Type tests of the types that an app and a binding read. The typecheck pass of vitest
// (`test.typecheck` in vite.config.ts) checks this file. So a probe that compiles without its
// error fails the run, and so does an `expectTypeOf` whose two types differ.

const errorOfValue: WidgetError = {
  code: 40,
  message: "[40] Failed to evaluate '{{$form.user.name}}': the cause",
  field: 'props.text',
  hasGoodUpdate: false,
};

const errorWithoutField: WidgetError = {
  code: 12,
  message: '[12] the cause',
  hasGoodUpdate: true,
};

// @ts-expect-error an error says if the widget has the values of an older computation
const errorWithoutGoodUpdate: WidgetError = { code: 12, message: '[12] the cause' };

const errorWithTextCode: WidgetError = {
  // @ts-expect-error the code is a number, as the code of the form health
  code: 'ENOENT',
  message: 'the cause',
  hasGoodUpdate: true,
};

const errorsOfTwoWidgets: WidgetErrors = {
  title: errorOfValue,
  'greeting[1]': errorWithoutField,
};

const writeIntoReport = (report: WidgetErrors): void => {
  // @ts-expect-error the report is read-only
  report['title'] = errorOfValue;
};

const viewModelWithoutError: Pick<WidgetViewModel, 'uid' | 'widgetError'> = {
  uid: 'title',
  widgetError: undefined,
};

// @ts-expect-error the view model always has the key, also for a widget without an error
const viewModelWithoutKey: Pick<WidgetViewModel, 'uid' | 'widgetError'> = { uid: 'title' };

describe('the types of the errors of the widgets', () => {
  it('gives an error its code, its message, its field and the sign of an older computation', () => {
    expectTypeOf<WidgetError>().toEqualTypeOf<{
      code: number;
      message: string;
      field?: string;
      hasGoodUpdate: boolean;
    }>();

    expect(errorOfValue.field).toBe('props.text');
    expect(errorWithoutField.field).toBeUndefined();
    expect(errorWithoutGoodUpdate).toBeDefined();
    expect(errorWithTextCode).toBeDefined();
  });

  it('gives the report as a read-only record by uid', () => {
    expectTypeOf<WidgetErrors>().toEqualTypeOf<Readonly<Record<Uid, WidgetError>>>();

    expect(Object.keys(errorsOfTwoWidgets)).toEqual(['title', 'greeting[1]']);
    expect(writeIntoReport).toBeTypeOf('function');
  });

  it('has the report in the state, and gives the report of each state from the selector', () => {
    expectTypeOf<State['instances']['errors']>().toEqualTypeOf<WidgetErrors>();
    expectTypeOf(widgetErrors).parameter(0).toEqualTypeOf<Observable<State>>();
    expectTypeOf(widgetErrors).returns.toEqualTypeOf<Observable<WidgetErrors>>();
  });

  it('has the error of the widget in the view model, also when the widget has none', () => {
    expectTypeOf<WidgetViewModel['widgetError']>().toEqualTypeOf<WidgetError | undefined>();

    expect(viewModelWithoutError.widgetError).toBeUndefined();
    expect(viewModelWithoutKey).toBeDefined();
  });

  it('names the event of the report', () => {
    expectTypeOf(formEventNames.widgetErrors).toEqualTypeOf<'widgetErrors'>();

    expect(formEventNames.widgetErrors).toBe('widgetErrors');
  });

  it('gives a binding the error of one widget, and a function that logs the report', () => {
    expectTypeOf(createWidgetErrorSource).returns.toEqualTypeOf<WidgetErrorSource>();
    expectTypeOf<WidgetErrorSource['get']>().toEqualTypeOf<(uid: Uid) => WidgetError | undefined>();
    expectTypeOf<WidgetErrorSource['subscribe']>().toEqualTypeOf<
      (uid: Uid, listener: () => void) => () => void
    >();
    expectTypeOf(noWidgetErrorSource).toEqualTypeOf<WidgetErrorSource>();
    expectTypeOf(createWidgetErrorLogger).returns.toEqualTypeOf<(errors: WidgetErrors) => void>();

    expect(noWidgetErrorSource.get('title')).toBeUndefined();
  });
});

describe('the type of the validator that a widget reads', () => {
  type LengthValidator = { required?: boolean; maxLength?: number };

  it('names only the rule `required`', () => {
    expectTypeOf<Validator>().toEqualTypeOf<{ required?: boolean }>();
    expectTypeOf<ControlTemplateData<string>['validator']>().toEqualTypeOf<Validator | undefined>();

    const templateData: ControlTemplateData<string> = { validator: { required: true } };
    expect(templateData.validator?.required).toBe(true);
    // @ts-expect-error the name of the rule is wrong
    expect(templateData.validator?.requried).toBeUndefined();
  });

  it('can be the type of another set of validators', () => {
    expectTypeOf<ControlTemplateData<string, LengthValidator>['validator']>().toEqualTypeOf<
      LengthValidator | undefined
    >();
  });

  it('does not limit the validator of a form definition', () => {
    const isIban = (value: unknown) => typeof value === 'string';
    const withOtherRules: InputWidget<string> = {
      uid: 'iban',
      kind: 'input',
      type: 'textinput',
      path: 'iban',
      validator: { rule: 'iban', check: isIban },
    };
    const inLayout: FormWidget = {
      uid: 'group',
      kind: 'layout',
      type: 'grid',
      children: [withOtherRules],
    };

    expectTypeOf<InputWidget<string>['validator']>().toBeAny();
    expect(inLayout.children).toEqual([withOtherRules]);
  });
});
