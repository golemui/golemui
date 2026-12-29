import { describe, expectTypeOf, it } from 'vitest';
import type {
  AppFormatTexts,
  AppWidgetText,
  DescribableIssue,
  DescribeIssuesOptions,
} from '../../agent';
import { describeData, describeIssues } from '../../agent';
import type { AppDocument } from '../format/app-document';
import type { AppWidget } from '../format/app-widget';
import type { AppIssue } from '../issues/app-issue';
import type { AppOperationIssue } from '../operations/operation-issue';
import type { AppRuntimeIssue } from '../runtime/app-runtime-issue';
import type { AppRuntimeOperationIssue } from '../runtime/app-runtime-operation';
import type { AppPageBody } from '../validate/page-body';

/** Checks an object literal against `AppFormatTexts`, with the check for unknown keys. */
function acceptTexts(_texts: AppFormatTexts): void {
  return undefined;
}

describe('the type of the issues that the text explains', () => {
  it('accepts each type of issue of the package', () => {
    expectTypeOf<AppIssue>().toExtend<DescribableIssue>();
    expectTypeOf<AppOperationIssue>().toExtend<DescribableIssue>();
    expectTypeOf<AppRuntimeIssue>().toExtend<DescribableIssue>();
    expectTypeOf<AppRuntimeOperationIssue>().toExtend<DescribableIssue>();
  });

  it('needs a code, a severity and a message', () => {
    expectTypeOf<{
      code: string;
      severity: 'error';
      message: string;
    }>().toExtend<DescribableIssue>();
    expectTypeOf<{ severity: 'error'; message: string }>().not.toExtend<DescribableIssue>();
    expectTypeOf<{ code: string; message: string }>().not.toExtend<DescribableIssue>();
    expectTypeOf<{ code: string; severity: 'error' }>().not.toExtend<DescribableIssue>();
  });

  it('is the one of the parameter, and the options have one key', () => {
    expectTypeOf(describeIssues).parameters.toEqualTypeOf<
      [issues: readonly DescribableIssue[], options?: DescribeIssuesOptions]
    >();
    expectTypeOf(describeIssues).returns.toEqualTypeOf<string>();
    expectTypeOf<DescribeIssuesOptions>().toEqualTypeOf<{ about?: 'batch' | 'document' }>();
  });
});

describe('the type of the data', () => {
  it('is any value, because a host has no type for its rows', () => {
    expectTypeOf(describeData).parameters.toEqualTypeOf<[value: unknown]>();
    expectTypeOf(describeData).returns.toEqualTypeOf<string>();
  });
});

describe('the types of the texts of a widget set', () => {
  it('have only these keys, and each one is optional', () => {
    expectTypeOf<AppWidgetText>().toEqualTypeOf<{
      readonly description?: string;
      readonly events?: { readonly [event: string]: string };
      readonly example?: AppWidget;
      readonly minorProps?: readonly string[];
    }>();
    expectTypeOf<AppFormatTexts>().toEqualTypeOf<{
      readonly widgets?: { readonly [widgetType: string]: AppWidgetText };
      readonly validators?: { readonly [validatorType: string]: string };
      readonly exampleApp?: AppDocument;
      readonly examplePage?: AppPageBody;
    }>();
  });

  it('refuse an unknown key', () => {
    acceptTexts({
      widgets: { heading: { description: 'The title of a part of the page.' } },
      validators: { string: 'required, minLength' },
    });
    acceptTexts({
      // @ts-expect-error `widget` is not a key of the texts.
      widget: {},
    });
    acceptTexts({
      widgets: {
        heading: {
          // @ts-expect-error `text` is not a key of the text of a widget.
          text: 'The title of a part of the page.',
        },
      },
    });
  });
});
