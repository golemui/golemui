import type {
  ActionWidget,
  DisplayWidget,
  Form,
  FormWidget,
  InputWidget,
  LayoutWidget,
  ReactiveExpression,
} from '@golemui/core';
import { type Validator } from '@golemui/gui-validators';
import type {
  AccordionProps,
  AlertProps,
  BadgeProps,
  ButtonProps,
  CalendarProps,
  CardProps,
  CheckboxProps,
  CurrencyProps,
  DatePickerProps,
  DateTimeCalendarProps,
  DateTimePickerProps,
  CompleteDateRange,
  DateRange,
  DateinputProps,
  DropdownProps,
  FileUploadProps,
  ImageProps,
  LinkProps,
  MultiDropdownProps,
  MultiFileUploadProps,
  MultiListProps,
  GridProps,
  ListProps,
  MarkdownProps,
  MarkdownTextProps,
  MenuButtonProps,
  BreadcrumbProps,
  MenuProps,
  ProgressProps,
  NumberinputProps,
  OptionValue,
  OtpProps,
  PasswordProps,
  RadiogroupProps,
  RatingProps,
  CheckboxGroupProps,
  RangeCalendarProps,
  RangeDateInputProps,
  RangeDatePickerProps,
  RangeDateTimeCalendarProps,
  RangeDateTimeInputProps,
  RangeDateTimePickerProps,
  RangeTimeInputProps,
  RangeTimePickerProps,
  MultiRangeCalendarProps,
  MultiRangeDateInputProps,
  MultiRangeDatePickerProps,
  MultiRangeDateTimeInputProps,
  MultiRangeDateTimeCalendarProps,
  MultiRangeDateTimePickerProps,
  MultiRangeTimeInputProps,
  MultiRangeTimePickerProps,
  DateTimeRange,
  TimeRange,
  RepeaterProps,
  SelectProps,
  SliderProps,
  SpinnerProps,
  TableProps,
  ChartProps,
  TypographyProps,
  SliderRange,
  RangeSliderProps,
  SidebarProps,
  TabsProps,
  DateTimeInputProps,
  TextareaProps,
  TextinputProps,
  TimeInputProps,
  TimePickerProps,
  ToggleProps,
} from './widget.props.js';
import type { FileItem } from './shared.js';

// -------------------
//
// Utils
//
// -------------------

type ExtractStates<S> = S extends Record<string, ReactiveExpression> ? keyof S : never;

/**
 * Make the uid propery optional on all widgets
 */
// A function type must stay a function type. When the object branch below maps one, a prop with a
// fixed list of texts accepts every text. The type tests of `golem-form.spec.ts` check it.
type DeepPartialUid<T> = T extends (...args: infer A) => infer R
  ? (...args: A) => DeepPartialUid<R>
  : T extends any[]
    ? DeepPartialUidArray<T>
    : T extends object
      ? {
          [K in keyof T as K extends 'uid' ? never : K]: DeepPartialUid<T[K]>;
        } & {
          uid?: string;
        }
      : T;

type DeepPartialUidArray<T extends any[]> = {
  [P in keyof T]: DeepPartialUid<T[P]>;
};

// -------------------
//
// Golem Form Builder
//
// -------------------

class GolemFormBuilder<
  FormType extends Record<string, any>,
  CustomWidget extends FormWidget<any, FormType> = never,
> {
  public create<States extends Record<string, ReactiveExpression>>(config: {
    states?: States;
    form: DeepPartialUid<GolemWidget<FormType, ExtractStates<States>, Validator, CustomWidget>>[];
  }): Form<ExtractStates<States>, FormType> {
    return {
      states: config.states,
      form: {
        uid: 'gui-root-uid',
        type: 'grid',
        kind: 'layout',
        children: config.form as any,
      } as LayoutWidget<ExtractStates<States>, FormType>,
    };
  }
}
/**
 * Creates a new GolemFormBuilder instance for building type-safe forms.
 *
 * @template FormType - The shape of the form data object
 * @template CustomWidget - Custom form widget type that extends Core.FormWidget, defaults to never
 *
 * @returns {GolemFormBuilder<FormType, CustomWidget>} A new GolemFormBuilder instance configured for the specified form type and custom widgets
 *
 * @example
 * ```typescript
 * type CustomHeadingWidget = {
 *   uid: string;
 *   kind: 'display';
 *   type: 'app-heading';
 *   props: {
 *     text: string;
 *     level?: number;
 *   };
 * };
 *
 * type FormType = { name: string; registerMode: boolean };
 *
 * // 1. Pass CustomHeadingWidget here.
 * // 2. Do NOT pass anything for States (it will be inferred in .create)
 * export const myDemoForm = golemForm<FormType, CustomHeadingWidget>().create({
 *   states: {
 *     registering: '$form.register === true',
 *   },
 *   form: [
 *     {
 *       kind: 'input',
 *       type: 'textinput',
 *       path: 'name',
 *       label: 'Label',
 *       'label.registering': '',
 *       props: { placeholder: '{{$form.name}}', 'placeholder.registering': 'asas' },
 *     },
 *     // Custom widget usage
 *     {
 *       kind: 'display',
 *       type: 'app-heading',
 *       props: { text: 'User Details', level: 1 },
 *     },
 *     {
 *       kind: 'input',
 *       type: 'textinput',
 *       path: 'something',
 *       label: '{{$form.name ? $form.name : "No name yet"}}',
 *     },
 *     {
 *       kind: 'layout',
 *       type: 'grid',
 *       props: { direction: 'row' },
 *       children: [
 *         {
 *           kind: 'input',
 *           type: 'textinput',
 *           path: 'surname',
 *           props: { hint: 'not type safe' },
 *         },
 *         // Nested custom widget
 *         {
 *           kind: 'display',
 *           type: 'app-heading',
 *           props: { text: 'Nested Heading', level: 2 },
 *         },
 *       ],
 *     },
 *   ],
 * });
 * ```
 */
export function golemForm<
  FormType extends Record<string, any>,
  CustomWidget extends FormWidget<any, FormType> = never,
>(): GolemFormBuilder<FormType, CustomWidget> {
  return new GolemFormBuilder<FormType, CustomWidget>();
}

// -------------------
//
// Golem Widgets
//
// -------------------

type GolemWidget<
  FormType extends Record<string, any>,
  States extends string,
  V,
  CustomWidget extends FormWidget<any, FormType> = never,
> =
  | GuiAccordion<FormType, States, V, CustomWidget>
  | GuiCard<FormType, States, V, CustomWidget>
  | GuiAlert<FormType, States>
  | GuiBadge<FormType, States>
  | GuiProgress<FormType, States>
  | GuiSpinner<FormType, States>
  | GuiTypography<FormType, States>
  | GuiImage<FormType, States>
  | GuiTable<FormType, States>
  | GuiChart<FormType, States>
  | GuiButton<FormType, States>
  | GuiLink<FormType, States>
  | GuiMenuButton<FormType, States>
  | GuiBreadcrumb<FormType, States>
  | GuiMenu<FormType, States>
  | GuiCalendar<FormType, States, V>
  | GuiCheckbox<FormType, States, V>
  | GuiDateTimeCalendar<FormType, States, V>
  | GuiCurrency<FormType, States, V>
  | GuiDateinput<FormType, States, V>
  | GuiDatePicker<FormType, States, V>
  | GuiDateTimeInput<FormType, States, V>
  | GuiDateTimePicker<FormType, States, V>
  | GuiDropdown<FormType, States, V>
  | GuiFileUpload<FormType, States, V>
  | GuiList<FormType, States, V>
  | GuiMarkdown<FormType, States, V>
  | GuiMarkdownText<FormType, States>
  | GuiMultiDropdown<FormType, States, V>
  | GuiMultiFileUpload<FormType, States, V>
  | GuiMultiList<FormType, States, V>
  | GuiNumberinput<FormType, States, V>
  | GuiOtp<FormType, States, V>
  | GuiPassword<FormType, States, V>
  | GuiRadiogroup<FormType, States, V>
  | GuiCheckboxGroup<FormType, States, V>
  | GuiRating<FormType, States, V>
  | GuiMultiRangeCalendar<FormType, States, V>
  | GuiMultiRangeDateInput<FormType, States, V>
  | GuiMultiRangeDatePicker<FormType, States, V>
  | GuiMultiRangeDateTimeInput<FormType, States, V>
  | GuiMultiRangeDateTimeCalendar<FormType, States, V>
  | GuiMultiRangeDateTimePicker<FormType, States, V>
  | GuiRangeCalendar<FormType, States, V>
  | GuiRangeDateInput<FormType, States, V>
  | GuiRangeDatePicker<FormType, States, V>
  | GuiRangeDateTimeInput<FormType, States, V>
  | GuiRangeDateTimeCalendar<FormType, States, V>
  | GuiRangeDateTimePicker<FormType, States, V>
  | GuiRangeSlider<FormType, States, V>
  | GuiRangeTimeInput<FormType, States, V>
  | GuiRangeTimePicker<FormType, States, V>
  | GuiMultiRangeTimeInput<FormType, States, V>
  | GuiMultiRangeTimePicker<FormType, States, V>
  | GuiRepeater<FormType, States, V, CustomWidget>
  | GuiSelect<FormType, States, V>
  | GuiSlider<FormType, States, V>
  | GuiGrid<FormType, States, V, CustomWidget>
  | GuiSidebar<FormType, States, V, CustomWidget>
  | GuiTabs<FormType, States, V, CustomWidget>
  | GuiTextarea<FormType, States, V>
  | GuiTextInput<FormType, States, V>
  | GuiTimeInput<FormType, States, V>
  | GuiTimePicker<FormType, States, V>
  | GuiToggle<FormType, States, V>
  | CustomWidget;

type GuiAccordion<
  FormType extends Record<string, any>,
  States extends string,
  V,
  CustomWidget extends FormWidget<any, FormType>,
> = LayoutWidget<
  States,
  FormType,
  AccordionProps,
  GolemWidget<FormType, States, V, CustomWidget>[]
> & { type: 'accordion' };

type GuiCard<
  FormType extends Record<string, any>,
  States extends string,
  V,
  CustomWidget extends FormWidget<any, FormType>,
> = LayoutWidget<States, FormType, CardProps, GolemWidget<FormType, States, V, CustomWidget>[]> & {
  type: 'card';
};

/** A gui display widget sends no event, so its type has no `on`. */
type GuiDisplayWidget<
  FormType extends Record<string, any>,
  States extends string,
  Props extends Record<string, any>,
> = Omit<DisplayWidget<States, FormType, Props>, 'on'>;

type GuiAlert<FormType extends Record<string, any>, States extends string> = GuiDisplayWidget<
  FormType,
  States,
  AlertProps
> & { type: 'alert' };

type GuiBadge<FormType extends Record<string, any>, States extends string> = GuiDisplayWidget<
  FormType,
  States,
  BadgeProps
> & { type: 'badge' };

type GuiProgress<FormType extends Record<string, any>, States extends string> = GuiDisplayWidget<
  FormType,
  States,
  ProgressProps
> & { type: 'progress' };

type GuiSpinner<FormType extends Record<string, any>, States extends string> = GuiDisplayWidget<
  FormType,
  States,
  SpinnerProps
> & { type: 'spinner' };

type GuiTypography<FormType extends Record<string, any>, States extends string> = GuiDisplayWidget<
  FormType,
  States,
  TypographyProps
> & { type: 'typography' };

type GuiImage<FormType extends Record<string, any>, States extends string> = GuiDisplayWidget<
  FormType,
  States,
  ImageProps
> & { type: 'image' };

/** A table sends `click` when the user picks a row, so its type keeps `on`. */
type GuiTable<FormType extends Record<string, any>, States extends string> = DisplayWidget<
  States,
  FormType,
  TableProps
> & { type: 'table' };

/** A chart sends `click` when the user picks a point, so its type keeps `on`. */
type GuiChart<FormType extends Record<string, any>, States extends string> = DisplayWidget<
  States,
  FormType,
  ChartProps
> & { type: 'chart' };

type GuiButton<FormType extends Record<string, any>, States extends string> = ActionWidget<
  States,
  FormType,
  ButtonProps
> & { type: 'button' };

type GuiLink<FormType extends Record<string, any>, States extends string> = ActionWidget<
  States,
  FormType,
  LinkProps
> & { type: 'link' };

type GuiMenuButton<FormType extends Record<string, any>, States extends string> = ActionWidget<
  States,
  FormType,
  MenuButtonProps
> & { type: 'menuButton' };

type GuiBreadcrumb<FormType extends Record<string, any>, States extends string> = ActionWidget<
  States,
  FormType,
  BreadcrumbProps
> & { type: 'breadcrumb' };

type GuiMenu<FormType extends Record<string, any>, States extends string> = ActionWidget<
  States,
  FormType,
  MenuProps
> & { type: 'menu' };

type GuiCalendar<FormType extends Record<string, any>, States extends string, V> = InputWidget<
  string,
  States,
  FormType,
  CalendarProps,
  V
> & { type: 'calendar' };

type GuiDateTimeCalendar<
  FormType extends Record<string, any>,
  States extends string,
  V,
> = InputWidget<string, States, FormType, DateTimeCalendarProps, V> & {
  type: 'dateTimeCalendar';
};

type GuiCheckbox<FormType extends Record<string, any>, States extends string, V> = InputWidget<
  boolean,
  States,
  FormType,
  CheckboxProps,
  V
> & { type: 'checkbox' };

type GuiCurrency<FormType extends Record<string, any>, States extends string, V> = InputWidget<
  number,
  States,
  FormType,
  CurrencyProps,
  V
> & { type: 'currency' };

type GuiDateinput<FormType extends Record<string, any>, States extends string, V> = InputWidget<
  string,
  States,
  FormType,
  DateinputProps,
  V
> & { type: 'dateInput' };

type GuiDatePicker<FormType extends Record<string, any>, States extends string, V> = InputWidget<
  string,
  States,
  FormType,
  DatePickerProps,
  V
> & { type: 'datePicker' };

type GuiDateTimePicker<
  FormType extends Record<string, any>,
  States extends string,
  V,
> = InputWidget<string, States, FormType, DateTimePickerProps, V> & {
  type: 'dateTimePicker';
};

type GuiDropdown<FormType extends Record<string, any>, States extends string, V> = InputWidget<
  OptionValue,
  States,
  FormType,
  DropdownProps<unknown>,
  V
> & { type: 'dropdown' };

type GuiFileUpload<FormType extends Record<string, any>, States extends string, V> = InputWidget<
  FileItem | null,
  States,
  FormType,
  FileUploadProps,
  V
> & { type: 'fileUpload' };

type GuiList<FormType extends Record<string, any>, States extends string, V> = InputWidget<
  OptionValue,
  States,
  FormType,
  ListProps<unknown>,
  V
> & { type: 'list' };

type GuiMarkdown<FormType extends Record<string, any>, States extends string, V> = InputWidget<
  number,
  States,
  FormType,
  MarkdownProps,
  V
> & { type: 'markdown' };

type GuiMarkdownText<
  FormType extends Record<string, any>,
  States extends string,
> = GuiDisplayWidget<FormType, States, MarkdownTextProps> & { type: 'markdownText' };

type GuiMultiDropdown<FormType extends Record<string, any>, States extends string, V> = InputWidget<
  OptionValue[],
  States,
  FormType,
  MultiDropdownProps<unknown>,
  V
> & { type: 'multiDropdown' };

type GuiMultiFileUpload<
  FormType extends Record<string, any>,
  States extends string,
  V,
> = InputWidget<FileItem[], States, FormType, MultiFileUploadProps, V> & {
  type: 'multiFileUpload';
};

type GuiMultiList<FormType extends Record<string, any>, States extends string, V> = InputWidget<
  OptionValue[],
  States,
  FormType,
  MultiListProps<unknown>,
  V
> & { type: 'multiList' };

type GuiNumberinput<FormType extends Record<string, any>, States extends string, V> = InputWidget<
  number,
  States,
  FormType,
  NumberinputProps,
  V
> & { type: 'number' };

type GuiRadiogroup<FormType extends Record<string, any>, States extends string, V> = InputWidget<
  OptionValue,
  States,
  FormType,
  RadiogroupProps,
  V
> & {
  type: 'radiogroup';
};

type GuiCheckboxGroup<FormType extends Record<string, any>, States extends string, V> = InputWidget<
  OptionValue[],
  States,
  FormType,
  CheckboxGroupProps,
  V
> & {
  type: 'checkboxGroup';
};

type GuiRating<FormType extends Record<string, any>, States extends string, V> = InputWidget<
  number,
  States,
  FormType,
  RatingProps,
  V
> & { type: 'rating' };

type GuiSlider<FormType extends Record<string, any>, States extends string, V> = InputWidget<
  number,
  States,
  FormType,
  SliderProps,
  V
> & { type: 'slider' };

type GuiRangeSlider<FormType extends Record<string, any>, States extends string, V> = InputWidget<
  SliderRange,
  States,
  FormType,
  RangeSliderProps,
  V
> & { type: 'rangeSlider' };

type GuiRangeCalendar<FormType extends Record<string, any>, States extends string, V> = InputWidget<
  CompleteDateRange,
  States,
  FormType,
  RangeCalendarProps,
  V
> & {
  type: 'rangeCalendar';
};

type GuiRangeDateInput<
  FormType extends Record<string, any>,
  States extends string,
  V,
> = InputWidget<CompleteDateRange, States, FormType, RangeDateInputProps, V> & {
  type: 'rangeDateInput';
};

type GuiRangeDatePicker<
  FormType extends Record<string, any>,
  States extends string,
  V,
> = InputWidget<CompleteDateRange, States, FormType, RangeDatePickerProps, V> & {
  type: 'rangeDatePicker';
};

type GuiRangeDateTimeInput<
  FormType extends Record<string, any>,
  States extends string,
  V,
> = InputWidget<DateTimeRange, States, FormType, RangeDateTimeInputProps, V> & {
  type: 'rangeDateTimeInput';
};

type GuiRangeDateTimeCalendar<
  FormType extends Record<string, any>,
  States extends string,
  V,
> = InputWidget<DateTimeRange, States, FormType, RangeDateTimeCalendarProps, V> & {
  type: 'rangeDateTimeCalendar';
};

type GuiRangeDateTimePicker<
  FormType extends Record<string, any>,
  States extends string,
  V,
> = InputWidget<DateTimeRange, States, FormType, RangeDateTimePickerProps, V> & {
  type: 'rangeDateTimePicker';
};

type GuiRangeTimeInput<
  FormType extends Record<string, any>,
  States extends string,
  V,
> = InputWidget<TimeRange, States, FormType, RangeTimeInputProps, V> & {
  type: 'rangeTimeInput';
};

type GuiRangeTimePicker<
  FormType extends Record<string, any>,
  States extends string,
  V,
> = InputWidget<TimeRange, States, FormType, RangeTimePickerProps, V> & {
  type: 'rangeTimePicker';
};

type GuiMultiRangeCalendar<
  FormType extends Record<string, any>,
  States extends string,
  V,
> = InputWidget<DateRange[], States, FormType, MultiRangeCalendarProps, V> & {
  type: 'multiRangeCalendar';
};

type GuiMultiRangeDateInput<
  FormType extends Record<string, any>,
  States extends string,
  V,
> = InputWidget<DateRange[], States, FormType, MultiRangeDateInputProps, V> & {
  type: 'multiRangeDateInput';
};

type GuiMultiRangeTimeInput<
  FormType extends Record<string, any>,
  States extends string,
  V,
> = InputWidget<TimeRange[], States, FormType, MultiRangeTimeInputProps, V> & {
  type: 'multiRangeTimeInput';
};

type GuiMultiRangeDateTimeInput<
  FormType extends Record<string, any>,
  States extends string,
  V,
> = InputWidget<DateTimeRange[], States, FormType, MultiRangeDateTimeInputProps, V> & {
  type: 'multiRangeDateTimeInput';
};

type GuiMultiRangeDateTimeCalendar<
  FormType extends Record<string, any>,
  States extends string,
  V,
> = InputWidget<DateTimeRange[], States, FormType, MultiRangeDateTimeCalendarProps, V> & {
  type: 'multiRangeDateTimeCalendar';
};

type GuiMultiRangeDateTimePicker<
  FormType extends Record<string, any>,
  States extends string,
  V,
> = InputWidget<DateTimeRange[], States, FormType, MultiRangeDateTimePickerProps, V> & {
  type: 'multiRangeDateTimePicker';
};

type GuiMultiRangeDatePicker<
  FormType extends Record<string, any>,
  States extends string,
  V,
> = InputWidget<DateRange[], States, FormType, MultiRangeDatePickerProps, V> & {
  type: 'multiRangeDatePicker';
};

type GuiMultiRangeTimePicker<
  FormType extends Record<string, any>,
  States extends string,
  V,
> = InputWidget<TimeRange[], States, FormType, MultiRangeTimePickerProps, V> & {
  type: 'multiRangeTimePicker';
};

type GuiRepeater<
  FormType extends Record<string, any>,
  States extends string,
  V,
  CustomWidget extends FormWidget<any, FormType>,
> = InputWidget<
  Record<string, unknown>[],
  States,
  FormType,
  RepeaterProps<
    LayoutWidget<States, FormType, AccordionProps, GolemWidget<FormType, States, V, CustomWidget>[]>
  >,
  V
> & { type: 'repeater' };

type GuiSelect<FormType extends Record<string, any>, States extends string, V> = InputWidget<
  OptionValue,
  States,
  FormType,
  SelectProps,
  V
> & { type: 'select' };

type GuiGrid<
  FormType extends Record<string, any>,
  States extends string,
  V,
  CustomWidget extends FormWidget<any, FormType>,
> = LayoutWidget<States, FormType, GridProps, GolemWidget<FormType, States, V, CustomWidget>[]> & {
  type: 'grid';
};

type GuiSidebar<
  FormType extends Record<string, any>,
  States extends string,
  V,
  CustomWidget extends FormWidget<any, FormType>,
> = LayoutWidget<
  States,
  FormType,
  SidebarProps,
  GolemWidget<FormType, States, V, CustomWidget>[]
> & {
  type: 'sidebar';
};

type GuiTabs<
  FormType extends Record<string, any>,
  States extends string,
  V,
  CustomWidget extends FormWidget<any, FormType>,
> = LayoutWidget<States, FormType, TabsProps, GolemWidget<FormType, States, V, CustomWidget>[]> & {
  type: 'tabs';
};

type GuiTextarea<FormType extends Record<string, any>, States extends string, V> = InputWidget<
  string,
  States,
  FormType,
  TextareaProps,
  V
> & { type: 'textarea' };

type GuiTextInput<FormType extends Record<string, any>, States extends string, V> = InputWidget<
  string,
  States,
  FormType,
  TextinputProps,
  V
> & { type: 'textinput' };

type GuiOtp<FormType extends Record<string, any>, States extends string, V> = InputWidget<
  string,
  States,
  FormType,
  OtpProps,
  V
> & { type: 'otp' };

type GuiPassword<FormType extends Record<string, any>, States extends string, V> = InputWidget<
  string,
  States,
  FormType,
  PasswordProps,
  V
> & { type: 'password' };

type GuiTimeInput<FormType extends Record<string, any>, States extends string, V> = InputWidget<
  string,
  States,
  FormType,
  TimeInputProps,
  V
> & { type: 'timeInput' };

type GuiTimePicker<FormType extends Record<string, any>, States extends string, V> = InputWidget<
  string,
  States,
  FormType,
  TimePickerProps,
  V
> & { type: 'timePicker' };

type GuiDateTimeInput<FormType extends Record<string, any>, States extends string, V> = InputWidget<
  string,
  States,
  FormType,
  DateTimeInputProps,
  V
> & { type: 'dateTimeInput' };

type GuiToggle<FormType extends Record<string, any>, States extends string, V> = InputWidget<
  boolean,
  States,
  FormType,
  ToggleProps,
  V
> & { type: 'toggle' };
