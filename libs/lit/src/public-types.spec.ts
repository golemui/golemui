import type { formEventNames, FormWidget } from '@golemui/core';
import { describe, expect, expectTypeOf, it } from 'vitest';
import { FormElement, type WidgetErrorFallback, type WidgetSetFormElement } from './index';

// Type tests of the widget error API of the Lit forms. The type check of the spec files
// (`tsc -p libs/lit/tsconfig.spec.json`) checks this file. So an `expectTypeOf` whose two types
// differ fails it, and so does a probe that compiles without its error.

describe('the types of the widget errors', () => {
  it('types widgetErrorFallback as a function of an Error and the widget', () => {
    expectTypeOf<WidgetErrorFallback>().parameters.toEqualTypeOf<[Error, FormWidget<string>]>();
    expectTypeOf<WidgetErrorFallback>().returns.toBeUnknown();
    expectTypeOf<FormElement['widgetErrorFallback']>().toEqualTypeOf<
      WidgetErrorFallback | undefined
    >();
    expectTypeOf<WidgetSetFormElement['widgetErrorFallback']>().toEqualTypeOf<
      WidgetErrorFallback | undefined
    >();

    const fallback: WidgetErrorFallback = (error, widget) => `${widget.uid}: ${error.message}`;
    // @ts-expect-error the first argument is an Error, not a text
    const withTextError: WidgetErrorFallback = (error: string) => error;
    expect(fallback(new Error('[40] the cause'), { uid: 'total' } as FormWidget<string>)).toBe(
      'total: [40] the cause',
    );
    expect(withTextError).toBeTypeOf('function');
  });

  it('names the widgetErrors event as core does', () => {
    expectTypeOf(FormElement.WIDGET_ERRORS_EVENT).toEqualTypeOf<
      typeof formEventNames.widgetErrors
    >();
    expect(FormElement.WIDGET_ERRORS_EVENT).toBe('widgetErrors');
  });
});
