import { type Localizable } from '@golemui/core';
import type {
  DateRange,
  DateTimeRange,
  DisabledTimeRange,
  GuiPlacement,
  ListItem,
  Option,
  TimeRange,
} from '@golemui/gui-components';

// The value types belong to the gui-* elements; form definitions use them through this module.
export type {
  CompleteDateRange,
  DateRange,
  DateTimeRange,
  DisabledTimeRange,
  ListItem,
  Option,
  OptionValue,
  TimeRange,
} from '@golemui/gui-components';

export type AccordionProps = {
  singleOpen?: boolean;
  defaultOpen?: { [key: string]: boolean };
  renderMode?: 'all' | 'activeOnly';
  sections: { label: Localizable; uid: string }[];
};

// TODO: implement this
export type ButtonProps = {
  variant?: 'filled' | 'outlined' | 'link';
  icon?: string;
  iconPosition?: 'left' | 'right';
  /**
   * The button's accessible name when it shows no label, such as an icon-only button. Screen
   * readers announce it; with a label, the label is the name and this is ignored.
   */
  ariaLabel?: Localizable;
  /**
   * A short text shown next to the button while the pointer rests on it or it has keyboard
   * focus, with `gui-tooltip`. It describes the button; on a button with no label and no
   * `ariaLabel`, such as an icon-only one, it is the button's name instead.
   */
  tooltip?: Localizable;
};

export type LinkProps = {
  /**
   * The URL the link goes to. It interpolates `{{ }}`, and it is checked when the link renders:
   * only `http:`, `https:`, `mailto:`, `tel:` and relative URLs render as a link. Any other, such
   * as `javascript:`, renders the label as text.
   */
  href: string;
  /** Where the link opens: `_self`, this page (the default), or `_blank`, a new one. */
  target?: '_self' | '_blank';
  /** How the link looks: `inline`, a link in text (the default), or a `button` or `outlined` button. */
  variant?: 'inline' | 'button' | 'outlined';
  icon?: string;
  iconPosition?: 'left' | 'right';
  /**
   * The link's accessible name when it shows no label, such as an icon-only link. Screen readers
   * announce it; with a label, the label is the name and this is ignored.
   */
  ariaLabel?: Localizable;
  /**
   * A short text shown next to the link while the pointer rests on it or it has keyboard focus,
   * with `gui-tooltip`. It describes the link; on a link with no label and no `ariaLabel`, such as
   * an icon-only one, it is the link's name instead.
   */
  tooltip?: Localizable;
};

/** An action in a menu. */
export type MenuButtonAction = {
  /** The text of the item. */
  label: Localizable;
  /** What the menu's event carries in `detail.value` when the user picks the item. */
  value: string;
  /** Shows the item but stops the user picking it. */
  disabled?: boolean;
};

/** A line between two groups of a menu's items. */
export type MenuButtonSeparator = { separator: true };

export type MenuButtonItem = MenuButtonAction | MenuButtonSeparator;

export type MenuButtonProps = {
  /** The menu's items, in order. */
  items: MenuButtonItem[];
  /** Where the menu opens, next to its button. Defaults to `bottom-start`. */
  placement?: GuiPlacement;
  /** The button's style. */
  variant?: ButtonProps['variant'];
  /** An icon on the button: a Material Icons ligature name. */
  icon?: string;
  /** The side of the label the icon is on. */
  iconPosition?: ButtonProps['iconPosition'];
  /**
   * The button's accessible name when it shows no label, such as an icon-only "⋮" button. Screen
   * readers announce it, and the menu takes its name from the button.
   */
  ariaLabel?: Localizable;
  /**
   * A short text shown next to the button while the pointer rests on it or it has keyboard
   * focus, with `gui-tooltip`. It describes the button; on a button with no label and no
   * `ariaLabel`, such as an icon-only one, it is the button's name instead.
   */
  tooltip?: Localizable;
};

/** A step of a breadcrumb trail. */
export type BreadcrumbItem = {
  /** The text of the step. */
  label: Localizable;
  /** What the breadcrumb's `click` event carries in `detail.value` when the user picks the step. */
  value: string;
};

export type BreadcrumbProps = {
  /**
   * The trail, from the top level down. The last item is the current page: it shows as plain
   * text, and the user can't pick it.
   */
  items: BreadcrumbItem[];
};

/** An item of a navigation menu: a destination, or a group of items when it has `items`. */
export type MenuItem = {
  /** The text of the item. */
  label: Localizable;
  /**
   * The item's value, unique in the menu. A destination sends it in the `click` event's
   * `detail.value`; a group uses it for its ids, and `current` names it.
   */
  value: string;
  /** An icon before the label: a Material Icons ligature name. */
  icon?: string;
  /** Shows the item but stops the user picking it, or opening it for a group. */
  disabled?: boolean;
  /** The items of a group. Its button only opens and closes them: it emits no event. */
  items?: MenuItem[];
};

export type MenuOrientation = 'vertical' | 'horizontal';

export type MenuProps = {
  /** The menu's items, in order. */
  items: MenuItem[];
  /**
   * `vertical` (the default) lays the items out in a column, and groups open in place.
   * `horizontal` lays the first level out in a row, and its groups open dropdowns.
   */
  orientation?: MenuOrientation;
  /**
   * The value of the item of the current page. It is marked as the current page, and the groups
   * that hold it start open. Interpolated, so it can follow the form's data or metadata.
   */
  current?: string;
};

export type Autocomplete = 'on' | 'off' | (string & {});

export type TextinputProps = {
  hint?: string;
  placeholder?: string;
  icon?: string;
  autocomplete?: Autocomplete;
};

export type TagsSeparator = 'Enter' | ',' | 'Tab' | 'blur' | (string & {});

export type TagsProps = {
  hint?: string;
  placeholder?: string;
  icon?: string;
  separators?: TagsSeparator[];
  allowDuplicates?: boolean;
  trim?: boolean;
  removeAriaLabel?: string;
  removeIcon?: string;
};

/**
 * A one-time code field: the digits of a verification code, one box per digit. The code is as
 * long as the validator's `exactLength`, 6 without one.
 */
export type OtpProps = {
  hint?: string;
  /**
   * Splits the boxes into groups with a gap between them, such as `[3, 3]` for `123 456`. The
   * sizes must add up to the code's length, the validator's `exactLength` (6 without one). It
   * changes how the code looks, never the value.
   */
  groups?: number[];
};

export type PasswordProps = {
  hint?: string;
  placeholder?: string;
  icon?: string;
  autocomplete?: Autocomplete;
  showPasswordIcon?: string;
  hidePasswordIcon?: string;
  showPasswordLabel?: string;
  hidePasswordLabel?: string;
};

export type CurrencyProps = {
  currency?: string;
  step?: number;
  maximumFractionDigits?: number;
  minimumFractionDigits?: number;
  hint?: string;
  placeholder?: string;
  icon?: string;
  autocomplete?: Autocomplete;
};

export type TextareaProps = {
  hint?: string;
  placeholder?: string;
  autocomplete?: Autocomplete;
  counterMode?: 'remaining' | 'current';
  minimumHeight?: number;
  autoGrow?: boolean;
};

type MarkdownButtons = 'H' | 'B' | 'I' | 'S' | 'Q' | 'L' | 'OL' | 'UL' | '|';
export type MarkdownProps = {
  /**
   * A collection of markdown-style formatting tokens.
   * * @remarks
   * Each token corresponds to a specific text decoration:
   * - **H**: Heading -> `### Title`
   * - **B**: Bold -> `**some text**`
   * - **I**: Italic -> `_some text_`
   * - **S**: Strikethrough -> `~~strikethrough~~`
   * - **Q**: Quote -> `> some text`
   * - **L**: Link -> `[some text](url)`
   * - **NL**: Ordered list -> `1. some text`
   * - **UL**: Unordered list -> `- some text`
   * - **|**: Separator -> `|`
   * * @example
   * ```ts
   * const toolbar = ['H', 'B', 'I', 'S', 'Q', 'L', '|', 'OL', 'UL'];
   * ```
   */
  tools?: MarkdownButtons[];
  headingTitle?: string;
  boldTitle?: string;
  italicTitle?: string;
  strikethroughTitle?: string;
  quoteTitle?: string;
  linkTitle?: string;
  orderedListTitle?: string;
  unorderedListTitle?: string;
  splitViewTitle?: string;
  toolbarAriaLabel?: string;
  defaultOpenPreview?: boolean;
} & TextareaProps;

export type CalendarProps = {
  /**
   * An optional descriptive text providing guidance or information about the associated field or functionality.
   */
  hint?: string;
  /**
   * A string representing the icon for navigating to the previous month.
   * This variable is optional and may define a custom icon as a CSS class
   * that will be used to visually represent the "previous month" navigation button.
   */
  prevMonthIcon?: string;
  /**
   * A string representing the icon for navigating to the previous month.
   * This variable is optional and may define a custom icon as a CSS class
   * that will be used to visually represent the "next month" navigation button.
   */
  nextMonthIcon?: string;
  /**
   * An optional string that represents the ARIA label for the previous month's navigation button.
   * This label is used to improve accessibility by providing screen readers with descriptive text.
   */
  prevMonthAriaLabel?: string;
  /**
   * An optional string that represents the ARIA label for the next month's navigation button.
   * This label is used to improve accessibility by providing screen readers with descriptive text.
   */
  nextMonthAriaLabel?: string;
  /**
   * An optional string that represents the ARIA label for the year-selector toggle button in the
   * calendar header. The current year is appended to it. Defaults to 'Select year'.
   */
  selectYearAriaLabel?: string;
  /**
   * An optional string that represents the ARIA label for the year-selector grid.
   * Defaults to 'Year selection'.
   */
  yearGridAriaLabel?: string;
  /**
   * Specifies the formatting style for displaying the day portion of a date.
   *
   * The variable `dayFormat` can accept one of the following values:
   * - 'numeric': Displays the day as a numeric value without leading zeros (e.g., 1, 15, 31).
   * - '2-digit': Displays the day as a two-digit value with leading zeros if necessary (e.g., 01, 15, 31).
   *
   * This is typically used to configure date formatting options for internationalization purposes.
   */
  dayFormat?: 'numeric' | '2-digit';
  /**
   * Specifies the format of the weekday to be used.
   * Acceptable values are:
   * - 'short': Abbreviated format of the weekday (e.g., Mon, Tue).
   * - 'long': Full name of the weekday (e.g., Monday, Tuesday).
   * - 'narrow': Minimal format of the weekday, typically a single letter (e.g., M, T).
   * This property is typically used to customize the presentation of weekday names.
   */
  weekdayFormat?: 'short' | 'long' | 'narrow';
  /**
   * Specifies the format style to use when displaying month values.
   *
   * The accepted formats are:
   * - 'numeric': Displays the month as a number without leading zeros (e.g., "1" for January).
   * - '2-digit': Displays the month as a two-digit number with leading zeros as necessary (e.g., "01" for January).
   * - 'long': Displays the month as a full name (e.g., "January").
   * - 'short': Displays the month as an abbreviated name (e.g., "Jan").
   * - 'narrow': Displays a single letter representation of the month (e.g., "J" for January).
   *
   * This property is optional. When not specified, the default formatting behavior may depend on the context or implementation.
   */
  monthFormat?: 'numeric' | '2-digit' | 'long' | 'short' | 'narrow';
  /**
   * Represents the earliest allowable date in the calendar.
   * The value is optional and can be assigned as a string in an ISO date format.
   */
  minDate?: string;
  /**
   * Represents the latest allowable date in the calendar.
   * The value is optional and can be assigned as a string in an ISO date format.
   */
  maxDate?: string;
  /**
   * Represents an optional property that defines a set of date ranges
   * which are disabled or unavailable for selection.
   *
   * @type {DateRange[] | undefined}
   */
  disabledRanges?: DateRange[];
  /**
   * Specifies the number of months to be displayed in the calendar.
   * Default is 1.
   */
  numberOfMonths?: number;
};

/** Shared by every typed date/time widget that can be left half-filled. */
export type IncompleteMessageProps = {
  incompleteMessage?: Localizable;
};

/**
 * The opt-in select → edit → confirm flow on the range widgets' pills:
 * clicking a pill selects it and reveals in-pill action icons; Edit (icon, or
 * F2/E on the focused pill) loads it back into the compose surface, and
 * Confirm commits the replacement (Escape cancels) while the pill's label
 * live-previews the working value. `{label}` tokens are interpolated with the
 * range's display label at interaction time.
 */
export type RangeEditProps = {
  /** Enables selecting and editing pills in place. Defaults to false. */
  allowEdit?: boolean;
  /** Tooltip label of the pill's Edit icon. Defaults to 'Edit'. */
  editLabel?: Localizable;
  /** Edit hint joined into the pill's aria-description; `{label}` carries the range. Defaults to 'Edit range {label}'. */
  editAriaLabel?: Localizable;
  /** Tooltip label of the pill's Confirm icon. Defaults to 'Confirm'. */
  confirmEditLabel?: Localizable;
  /** Tooltip label of the pill's Cancel icon. Defaults to 'Cancel'. */
  cancelEditLabel?: Localizable;
  /** aria-live announcement when an edit starts. Defaults to 'Editing range {label}.'. */
  editStartedMessage?: Localizable;
  /** aria-live announcement when an edit commits. Defaults to 'Range updated to {label}.'. */
  editCommittedMessage?: Localizable;
  /** aria-live announcement when an edit is cancelled. Defaults to 'Edit cancelled.'. */
  editCancelledMessage?: Localizable;
};

/**
 * Calendar with an embedded time picker. The value is a local ISO date-time
 * (YYYY-MM-DDTHH:mm:ss), emitted only when both the day and the time are
 * selected; picking a different day clears the time and emits null. With
 * numberOfMonths > 1 the time row and grid render on the first panel only.
 */
export type DateTimeCalendarProps = CalendarProps &
  IncompleteMessageProps & {
    /** '12' or '24'. Defaults to the locale's hour cycle. */
    hourFormat?: '12' | '24';
    /** Minutes between selectable slots. Defaults to 30. */
    minuteStep?: number;
    /** First selectable time (ISO time, inclusive). Defaults to '00:00:00'. */
    minTime?: string;
    /** Last selectable time (ISO time, inclusive). Defaults to '23:59:59'. */
    maxTime?: string;
    /** Times inside these ranges render disabled; entries can scope per day. */
    disabledTimeRanges?: DisabledTimeRange[];
    /** Allows typing a time in the input; when false (default) times come only from the grid. */
    allowCustomTime?: boolean;
    /** Visible heading on the time picker. Defaults to "Time". */
    timeLabel?: Localizable;
    minTimeMessage?: Localizable;
    maxTimeMessage?: Localizable;
    disabledTimeRangeMessage?: Localizable;
    /** Shown in the time grid when the bounds yield no slots. Defaults to 'No available times'. */
    noAvailableTimesMessage?: Localizable;
  };

/** A calendar that picks one date range, `{ start, end }`. The multi-range calendar adds to it. */
export type RangeCalendarProps = {
  /**
   * An optional descriptive text providing guidance or information about the associated widget or functionality.
   */
  hint?: string;
  /**
   * A string representing the icon for navigating to the previous month.
   * This variable is optional and may define a custom icon as a CSS class
   * that will be used to visually represent the "previous month" navigation button.
   */
  prevMonthIcon?: string;
  /**
   * A string representing the icon for navigating to the previous month.
   * This variable is optional and may define a custom icon as a CSS class
   * that will be used to visually represent the "next month" navigation button.
   */
  nextMonthIcon?: string;
  /**
   * An optional string that represents the ARIA label for the previous month's navigation button.
   * This label is used to improve accessibility by providing screen readers with descriptive text.
   */
  prevMonthAriaLabel?: string;
  /**
   * An optional string that represents the ARIA label for the next month's navigation button.
   * This label is used to improve accessibility by providing screen readers with descriptive text.
   */
  nextMonthAriaLabel?: string;
  /**
   * An optional string that represents the ARIA label for the year-selector toggle button in the
   * calendar header. The current year is appended to it. Defaults to 'Select year'.
   */
  selectYearAriaLabel?: string;
  /**
   * An optional string that represents the ARIA label for the year-selector grid.
   * Defaults to 'Year selection'.
   */
  yearGridAriaLabel?: string;
  /**
   * Specifies the formatting style for displaying the day portion of a date.
   *
   * The variable `dayFormat` can accept one of the following values:
   * - 'numeric': Displays the day as a numeric value without leading zeros (e.g., 1, 15, 31).
   * - '2-digit': Displays the day as a two-digit value with leading zeros if necessary (e.g., 01, 15, 31).
   *
   * This is typically used to configure date formatting options for internationalization purposes.
   */
  dayFormat?: 'numeric' | '2-digit';
  /**
   * Specifies the format of the weekday to be used.
   * Acceptable values are:
   * - 'short': Abbreviated format of the weekday (e.g., Mon, Tue).
   * - 'long': Full name of the weekday (e.g., Monday, Tuesday).
   * - 'narrow': Minimal format of the weekday, typically a single letter (e.g., M, T).
   * This property is typically used to customize the presentation of weekday names.
   */
  weekdayFormat?: 'short' | 'long' | 'narrow';
  /**
   * Specifies the format style to use when displaying month values.
   *
   * The accepted formats are:
   * - 'numeric': Displays the month as a number without leading zeros (e.g., "1" for January).
   * - '2-digit': Displays the month as a two-digit number with leading zeros as necessary (e.g., "01" for January).
   * - 'long': Displays the month as a full name (e.g., "January").
   * - 'short': Displays the month as an abbreviated name (e.g., "Jan").
   * - 'narrow': Displays a single letter representation of the month (e.g., "J" for January).
   *
   * This property is optional. When not specified, the default formatting behavior may depend on the context or implementation.
   */
  monthFormat?: 'numeric' | '2-digit' | 'long' | 'short' | 'narrow';
  /**
   * Represents the earliest allowable date in the calendar.
   * The value is optional and can be assigned as a string in an ISO date format.
   */
  minDate?: string;
  /**
   * Represents the latest allowable date in the calendar.
   * The value is optional and can be assigned as a string in an ISO date format.
   */
  maxDate?: string;
  /**
   * Represents an optional property that defines a set of date ranges
   * which are disabled or unavailable for selection.
   *
   * @type {DateRange[] | undefined}
   */
  disabledRanges?: DateRange[];
  /**
   * Error surfaced when a selected range spans one or more disabled days. The
   * whole range is rejected, rather than split around the disabled days —
   * consistent with the time pickers. Defaults to
   * "Invalid date: date is within a disabled range."
   */
  disabledDateRangeMessage?: Localizable;
  /**
   * Specifies the number of months to be displayed in the calendar.
   * Default is 1.
   */
  numberOfMonths?: number;
};

/** The ARIA label of the remove button on each range pill of the multi-range widgets. */
export type RemovePillProps = {
  /**
   * An optional string used as the ARIA label prefix for the remove button on each date range pill.
   */
  removePillAriaLabel?: string;
};

/** A calendar that picks several date ranges, shown as pills that can be edited. */
export type MultiRangeCalendarProps = RangeCalendarProps & RangeEditProps & RemovePillProps;

export type DateinputProps = IncompleteMessageProps & {
  hint?: string;
  icon?: string;
  dayAriaLabel?: string;
  monthAriaLabel?: string;
  yearAriaLabel?: string;
  invalidDateMessage?: Localizable;
  /** Earliest allowed date (ISO date, inclusive). */
  minDate?: string;
  /** Latest allowed date (ISO date, inclusive). */
  maxDate?: string;
  minDateMessage?: Localizable;
  maxDateMessage?: Localizable;
};

export type DateTimeInputProps = IncompleteMessageProps & {
  hint?: string;
  icon?: string;
  dayAriaLabel?: string;
  monthAriaLabel?: string;
  yearAriaLabel?: string;
  hourAriaLabel?: string;
  minuteAriaLabel?: string;
  dayPeriodAriaLabel?: string;
  hourFormat?: '12' | '24';
  minuteStep?: number;
  invalidDateMessage?: Localizable;
  /** Earliest allowed date (ISO date, inclusive). */
  minDate?: string;
  /** Latest allowed date (ISO date, inclusive). */
  maxDate?: string;
  /** First allowed time (ISO time, inclusive). */
  minTime?: string;
  /** Last allowed time (ISO time, inclusive). */
  maxTime?: string;
  minDateMessage?: Localizable;
  maxDateMessage?: Localizable;
  minTimeMessage?: Localizable;
  maxTimeMessage?: Localizable;
};

export type TimeInputProps = IncompleteMessageProps & {
  hint?: string;
  icon?: string;
  hourAriaLabel?: string;
  minuteAriaLabel?: string;
  dayPeriodAriaLabel?: string;
  hourFormat?: '12' | '24';
  minuteStep?: number;
  /** First allowed time (ISO time, inclusive). */
  minTime?: string;
  /** Last allowed time (ISO time, inclusive). */
  maxTime?: string;
  minTimeMessage?: Localizable;
  maxTimeMessage?: Localizable;
};

export type TimePickerProps = TimeInputProps &
  PickerToggleProps & {
    /** Times inside these ranges (both ends inclusive) render disabled. */
    disabledRanges?: TimeRange[];
    /** Allows typing a time in the input; when false (default) values come only from the list. */
    allowCustomTime?: boolean;
    height?: number;
    itemHeight?: number;
    disabledRangeMessage?: Localizable;
    noAvailableTimesMessage?: Localizable;
  };

/** A field to type one date range: the start and the end dates, each part by part. */
export type RangeDateInputProps = IncompleteMessageProps & {
  hint?: string;
  icon?: string;
  /** Text shown between the start and end dates. Defaults to '-'. */
  separator?: string;
  /** Accessible name of the start date field. An empty value removes it. Defaults to 'Start date'. */
  startDateAriaLabel?: string;
  /** Accessible name of the end date field. An empty value removes it. Defaults to 'End date'. */
  endDateAriaLabel?: string;
  dayAriaLabel?: string;
  monthAriaLabel?: string;
  yearAriaLabel?: string;
  invalidDateMessage?: Localizable;
};

/** A field to type several date ranges, shown as pills that can be edited. */
export type MultiRangeDateInputProps = RangeDateInputProps & RangeEditProps & RemovePillProps;

export type DateBoundsMessageProps = {
  minDateMessage?: Localizable;
  maxDateMessage?: Localizable;
  disabledDateRangeMessage?: Localizable;
};

/** The popup toggle button shared by the six pickers and the two dropdowns. */
export type PickerToggleProps = {
  toggleAriaLabel?: string;
};

export type DatePickerProps = CalendarProps &
  DateinputProps &
  DateBoundsMessageProps &
  PickerToggleProps;

export type DateTimePickerProps = DateTimeCalendarProps &
  DateTimeInputProps &
  DateBoundsMessageProps &
  PickerToggleProps;

/** A date range field with a calendar popup that picks one range. */
export type RangeDatePickerProps = RangeCalendarProps &
  RangeDateInputProps &
  DateBoundsMessageProps &
  PickerToggleProps;

export type MultiRangeDatePickerProps = MultiRangeCalendarProps &
  MultiRangeDateInputProps &
  DateBoundsMessageProps &
  PickerToggleProps;

/** A calendar with start and end time pickers that picks one date-time range. */
export type RangeDateTimeCalendarProps = Omit<
  RangeCalendarProps,
  'minDate' | 'maxDate' | 'disabledRanges' | 'disabledDateRangeMessage'
> &
  IncompleteMessageProps & {
    hourFormat?: '12' | '24';
    minuteStep?: number;
    /** Allows typing a time in each picker; when false (default) times come only from the grid. */
    allowCustomTime?: boolean;
    /** Visible heading on the start time picker. Defaults to "Start time". */
    startTimeLabel?: Localizable;
    /** Visible heading on the end time picker. Defaults to "End time". */
    endTimeLabel?: Localizable;
    /** Earliest allowed instant (ISO date-time, inclusive). */
    minDateTime?: string;
    /** Latest allowed instant (ISO date-time, inclusive). */
    maxDateTime?: string;
    minDateTimeMessage?: Localizable;
    maxDateTimeMessage?: Localizable;
    /** Disabled instant spans. Blocking a whole day is a span of 00:00:00–23:59:59. */
    disabledRanges?: DateTimeRange[];
    /** Error surfaced when a selected range steps over, or overlaps, a disabled span. */
    disabledRangeMessage?: Localizable;
    /** Shown in a time grid when the bounds yield no slots. Defaults to 'No available times'. */
    noAvailableTimesMessage?: Localizable;
    /**
     * ARIA label template for the grey per-day disabled-spans badge shown on
     * partially-blocked days; a `{count}` token is substituted with the number of
     * disabled spans on that day. Defaults to '{count} disabled ranges'.
     */
    disabledDayCountAriaLabel?: Localizable;
  };

/** A calendar with time pickers that picks several date-time ranges, shown as pills. */
export type MultiRangeDateTimeCalendarProps = RangeDateTimeCalendarProps &
  RangeEditProps &
  RemovePillProps & {
    /**
     * ARIA label template for the per-day count badge; a `{count}` token is
     * substituted with the number of ranges on that day. Defaults to '{count} ranges'.
     */
    dayCountAriaLabel?: Localizable;
  };

/** A field to type one time range: the start and the end times, each part by part. */
export type RangeTimeInputProps = IncompleteMessageProps & {
  hint?: string;
  icon?: string;
  separator?: string;
  startTimeAriaLabel?: string;
  endTimeAriaLabel?: string;
  hourAriaLabel?: string;
  minuteAriaLabel?: string;
  dayPeriodAriaLabel?: string;
  hourFormat?: '12' | '24';
  minuteStep?: number;
  /** First allowed time (ISO time, inclusive). */
  minTime?: string;
  /** Last allowed time (ISO time, inclusive). */
  maxTime?: string;
  minTimeMessage?: Localizable;
  maxTimeMessage?: Localizable;
  /** Shown when the entered "time out" is not strictly after "time in". */
  rangeOrderMessage?: Localizable;
};

/** A field to type several time ranges, shown as pills that can be edited. */
export type MultiRangeTimeInputProps = RangeTimeInputProps & RangeEditProps & RemovePillProps;

/** A field to type one date-time range: the start and the end, each part by part. */
export type RangeDateTimeInputProps = IncompleteMessageProps & {
  hint?: string;
  icon?: string;
  separator?: string;
  startDateTimeAriaLabel?: string;
  endDateTimeAriaLabel?: string;
  dayAriaLabel?: string;
  monthAriaLabel?: string;
  yearAriaLabel?: string;
  hourAriaLabel?: string;
  minuteAriaLabel?: string;
  dayPeriodAriaLabel?: string;
  hourFormat?: '12' | '24';
  minuteStep?: number;
  invalidDateMessage?: Localizable;
  /**
   * Earliest allowed date-time (ISO date-time, inclusive). Each endpoint of the
   * value is an instant, so the bound is an instant too: a date-only bound
   * cannot say whether its last day is allowed until 00:00 or 23:59.
   */
  minDateTime?: string;
  /** Latest allowed date-time (ISO date-time, inclusive). */
  maxDateTime?: string;
  minDateTimeMessage?: Localizable;
  maxDateTimeMessage?: Localizable;
};

/** A field to type several date-time ranges, shown as pills that can be edited. */
export type MultiRangeDateTimeInputProps = RangeDateTimeInputProps &
  RangeEditProps &
  RemovePillProps;

/** A date-time range field with a calendar and two time pickers that picks one range. */
export type RangeDateTimePickerProps = RangeDateTimeCalendarProps &
  RangeDateTimeInputProps &
  PickerToggleProps;

/**
 * The date-time range picker is the calendar (instant-space bounds, disabled
 * spans, two time pickers, per-day count badge) with the typed range input as
 * its trigger.
 */
export type MultiRangeDateTimePickerProps = MultiRangeDateTimeCalendarProps &
  MultiRangeDateTimeInputProps &
  PickerToggleProps;

/** A time range field with start and end time lists in a popup, that picks one range. */
export type RangeTimePickerProps = RangeTimeInputProps &
  PickerToggleProps & {
    /** Times inside these ranges (both ends inclusive) render disabled. */
    disabledRanges?: TimeRange[];
    /** Allows typing a time in the input; when false (default) values come only from the lists. */
    allowCustomTime?: boolean;
    height?: number;
    itemHeight?: number;
    /** Visible heading above the "time in" list in the popover. Defaults to "Start time". */
    startTimeLabel?: Localizable;
    /** Visible heading above the "time out" list in the popover. Defaults to "End time". */
    endTimeLabel?: Localizable;
    disabledRangeMessage?: Localizable;
    noAvailableTimesMessage?: Localizable;
  };

/** A time range field with start and end time lists that picks several ranges, shown as pills. */
export type MultiRangeTimePickerProps = RangeTimePickerProps & RangeEditProps & RemovePillProps;

export type NumberinputProps = {
  placeholder?: string;
  hint?: string;
  autocomplete?: Autocomplete;
  step?: number;
  minimum?: number;
  maximum?: number;
  autoGrow?: true;
};

/** A mark on a slider's track: at a value, with an optional label under the track. */
export type SliderMark = number | { value: number; label?: Localizable };

/** How a slider shows its value and its marks' values: `Intl.NumberFormat` options. */
export type SliderFormat = Pick<
  Intl.NumberFormatOptions,
  | 'style'
  | 'currency'
  | 'currencyDisplay'
  | 'unit'
  | 'unitDisplay'
  | 'minimumFractionDigits'
  | 'maximumFractionDigits'
  | 'useGrouping'
>;

export type SliderProps = {
  hint?: string;
  /** The lowest value. Defaults to 0. */
  minimum?: number;
  /** The highest value. Defaults to 100. */
  maximum?: number;
  /** The distance between values. Defaults to 1. */
  step?: number;
  /** `true` draws a tick at every step (up to 101); a list draws them at those values. */
  marks?: boolean | SliderMark[];
  format?: SliderFormat;
  /**
   * Where the value shows: at the end of the label (`label`, the default), over the thumb while it
   * is hovered, focused or dragged (`bubble`), in both, or nowhere (`hidden`). Assistive
   * technology reads it in every case.
   */
  valuePlacement?: 'label' | 'bubble' | 'both' | 'hidden';
};

/** A range slider's value. */
export type SliderRange = { start: number; end: number };

export type RangeSliderProps = SliderProps & {
  /** The start thumb's name for assistive technology. Defaults to "Minimum". */
  startLabel?: Localizable;
  /** The end thumb's name for assistive technology. Defaults to "Maximum". */
  endLabel?: Localizable;
};

export type CheckboxProps = {
  checkboxPosition?: 'left' | 'right';
  hint?: string;
};

export type ToggleProps = {
  togglePosition?: 'left' | 'right';
  hint?: string;
};

export type AlertProps = {
  text: string;
  level?: 'default' | 'info' | 'success' | 'warning' | 'error';
};

export type BadgeProps = {
  /**
   * The badge's text, such as "Paid". Its color is not read out, so the text carries the meaning:
   * "3 new messages", not "3".
   */
  text: Localizable;
  /** The intent the badge shows, as an alert's. Defaults to `default`, which is neutral. */
  level?: 'default' | 'info' | 'success' | 'warning' | 'error';
};

export type ProgressProps = {
  /** The bar's name, shown above it. Screen readers read it with the value. */
  label: Localizable;
  /** How far the task has got, from 0 to `max`. Without it the bar is indeterminate. */
  value?: number;
  /** The value of a finished task. Defaults to 100. */
  max?: number;
  /** Shows the percentage at the end of the label's line, in the form's language. */
  showValue?: boolean;
};

export type SpinnerProps = {
  /**
   * What the wait is for, such as "Loading results". Screen readers announce it when it changes.
   * Without it the spinner is decorative.
   */
  label?: Localizable;
};

/** The look of a typography widget, which also picks its tag. */
export type TypographyVariant = 'h1' | 'h2' | 'h3' | 'h4' | 'h5' | 'h6' | 'body' | 'small';

export type TypographyProps = {
  /** The text, plain: a line break in it is a line break on screen. */
  text: Localizable;
  /**
   * The look, and the tag: `h1` to `h6` render that heading, `body` (the default) and `small`
   * a paragraph. Headings are the page's outline for screen readers: don't skip levels.
   */
  variant?: TypographyVariant;
};

/** The proportions an image widget can take, width to height. */
export type ImageRatio = '1/1' | '4/3' | '3/2' | '16/9' | '21/9';

/** How an image fills the box its ratio gives it, as CSS `object-fit`. */
export type ImageFit = 'cover' | 'contain' | 'fill' | 'none';

export type ImageProps = {
  /** The image's URL. */
  src: string;
  /**
   * What the image shows, for screen readers and when it fails to load. `""` marks a decorative
   * image, which screen readers skip.
   */
  alt: Localizable;
  /** The proportions of the image's box. Without it the image keeps its own. */
  ratio?: ImageRatio;
  /** How the image fills a box of another shape. Defaults to `cover`. */
  fit?: ImageFit;
  /** A caption shown below the image. */
  caption?: Localizable;
  /** When the browser loads it: `lazy` (the default) waits until it is near the screen. */
  loading?: 'lazy' | 'eager';
};

/** A table's cell: what a row holds under a column's `key`. */
export type TableCell = string | number | boolean | null;

/** A table's row: its cells by column `key`. Keys no column names are ignored. */
export type TableRow = Record<string, TableCell>;

export type TableColumn = {
  /** The key of each row whose value the column shows. */
  key: string;
  /** The column's header. */
  label: Localizable;
  /** Where the column's cells sit. Defaults to `end` for a number column, `start` otherwise. */
  align?: 'start' | 'center' | 'end';
  /**
   * How the cells are shown: `text` (the default) as they are, `number`, `date` (an ISO date) and
   * `dateTime` (an ISO date with a time) formatted in the form's language. `dateTime` shows the
   * day and the time in the time zone of the browser, with no seconds. A value with no zone is a
   * local time. A value that doesn't parse is shown as it is.
   */
  type?: 'text' | 'number' | 'date' | 'dateTime';
};

export type TableProps = {
  /** The table's name, shown above it. Screen readers announce it with the table. */
  caption: Localizable;
  /** The columns, in order. */
  columns: TableColumn[];
  /** The rows, in order. */
  rows: TableRow[];
  /** The text of the one row shown when `rows` is empty. */
  emptyMessage?: Localizable;
};

/** The kind of chart a chart widget draws. */
export type ChartWidgetType = 'bar' | 'line' | 'area' | 'pie';

/** A chart's series: the key of each row whose value it draws, and its name in the legend. */
export type ChartWidgetSeries = {
  /** The key of each row whose value the series draws. */
  key: string;
  /** The series' name, in the legend and the tooltip. */
  name: Localizable;
};

export type ChartProps = {
  /**
   * The kind of chart: `bar`, `line`, `area` or `pie`. A pie draws a slice per row, sized by the
   * first series, and always shows its legend.
   */
  chartType: ChartWidgetType;
  /** The chart's name, shown below it. Screen readers announce it with the chart. */
  caption: Localizable;
  /** The rows, in order: one category each. */
  rows: TableRow[];
  /** The key of each row that holds its category: shown along the axis, or as a slice's label. */
  x: string;
  /** The series, in order. The legend shows with two or more. A pie draws the first series. */
  series: ChartWidgetSeries[];
  /** The proportions of the chart's box. Defaults to `16/9`. */
  ratio?: ImageRatio;
};

export type MarkdownTextProps = {
  md: string;
};

export type RepeaterProps<Template> = {
  addLabel?: string;
  removeLabel?: string;
  template: Template;
  title?: string;
  addButtonIcon?: string;
  removeButtonIcon?: string;
};

export type SelectProps = {
  hint?: string;
  icon?: string;
  autocomplete?: Autocomplete;
  options: Option[];
  placeholder?: string;
  labelField?: string;
  valueField?: string;
  invalidOptionMessage?: Localizable;
};

type ItemKeys<T> = T extends Record<string, any> ? keyof T : string;
export type DropdownProps<T> = PickerToggleProps & {
  placeholder?: string;
  hint?: string;
  icon?: string;
  autocomplete?: Autocomplete;
  items: ListItem<T>[];
  /**
   * Property widget used to display in the input when an item option is selected
   */
  labelField?: ItemKeys<T>;
  valueField?: ItemKeys<T>;
  searchFields?: ItemKeys<T>[];
  height?: number;
  itemHeight?: number;
  /**
   * Should match with one of the provided itemRenderer keys
   */
  itemRenderer?: string;
  /**
   * Time in milliseconds to wait on each keystroke to trigger the input event. Default: 500
   */
  inputDebounce?: number;
};

export type ListProps<T> = {
  hint?: string;
  items: ListItem<T>[];
  labelField?: ItemKeys<T>;
  valueField?: ItemKeys<T>;
  height?: number;
  itemHeight?: number;
  /**
   * Should match with one of the provided itemRenderer keys
   */
  itemRenderer?: string;
};

export type MultiDropdownProps<T> = DropdownProps<T> & {
  removeAriaLabel?: string;
  removeIcon?: string;
};

export type MultiListProps<T> = ListProps<T>;

/**
 * Shared by `fileUpload` and `multiFileUpload`. The widget is a one-line input:
 * the box is the drop target and holds the upload button; while a file uploads
 * the box itself becomes the progress bar. Message props accept a `{name}`
 * token that is replaced with the file name.
 */
export type FileUploadBaseProps = {
  hint?: string;
  icon?: string;
  /**
   * Accepted file types, e.g. `['image/*', '.pdf']`. Matched by the widget
   * before uploading (drag & drop bypasses the picker's own filter) and also
   * passed to the file picker as a hint.
   */
  accept?: string[];
  /** Maximum size per file, in bytes. Larger files are refused before uploading. */
  maxSize?: number;
  /** Text of the upload button inside the box. Defaults to 'Upload file' / 'Upload files'. */
  buttonLabel?: Localizable;
  /** Accessible name of the remove button. Defaults to 'Remove {name}'. */
  removeAriaLabel?: Localizable;
  /** Accessible name of the cancel button shown while uploading. Defaults to 'Cancel {name}'. */
  cancelAriaLabel?: Localizable;
  /** Accessible name of the retry button shown on a failed file. Defaults to 'Retry {name}'. */
  retryAriaLabel?: Localizable;
  /** Icon class for the remove/cancel button; falls back to the built-in icon. */
  removeIcon?: string;
  /** Icon class for the retry button; falls back to the built-in icon. */
  retryIcon?: string;
  /** Error shown when a file exceeds `maxSize`. Defaults to 'File exceeds the maximum size'. */
  maxSizeMessage?: Localizable;
  /** Error shown when a file does not match `accept`. Defaults to 'File type not accepted'. */
  acceptMessage?: Localizable;
  /** Default per-file error for a restored item whose upload never finished **/
  interruptedMessage?: Localizable;
  /** Shown inside the disabled box when the host provided no `uploadService`. */
  missingServiceMessage?: Localizable;
  /** aria-live announcement after a successful upload. Defaults to '{name} uploaded.'. */
  uploadedMessage?: Localizable;
  /** aria-live announcement after a removal. Defaults to '{name} removed.'. */
  removedMessage?: Localizable;
  /** aria-live announcement after a failed upload. Defaults to '{name} failed to upload.'. */
  failedMessage?: Localizable;
};

export type FileUploadProps = FileUploadBaseProps;

export type MultiFileUploadProps = FileUploadBaseProps;

export type RadiogroupProps = {
  hint?: string;
  options: Option[];
  labelField?: string;
  valueField?: string;
  direction?: 'row' | 'column';
  /** `segmented` shows the options as a row of joined buttons: for a few short options. */
  appearance?: 'default' | 'segmented';
};

export type CheckboxGroupProps = {
  hint?: string;
  /** The options to check, any number of them. */
  options: Option[];
  labelField?: string;
  valueField?: string;
  /** Lays the options out in a column (the default) or a row. */
  direction?: 'row' | 'column';
};

/** A rating's stars are the integer validator's `maximum` (5 without one). */
export type RatingProps = {
  hint?: string;
};

export type OneOfProps = {
  labelField?: string;
  valueField?: string;
};

/** The steps of a grid's `gap`. Each one is a `--gui-layout-gap-*` CSS variable. */
export type GridGap = 'none' | 'xs' | 'sm' | 'md' | 'lg' | 'xl';

/** How a grid row's children use its width. */
export type GridJustify = 'stretch' | 'start' | 'center' | 'end' | 'space-between';

export type GridProps = {
  /**
   * `column`, the default, stacks the children. `row` puts them on one line, sharing the width by
   * their `size`. Both stack below a 480px wide container.
   */
  direction?: 'row' | 'column';
  /**
   * Wraps the children in columns, and overrides `direction`: that many equal columns, which a
   * child spans by its `size`, or with `'auto'` as many columns as fit.
   */
  columns?: number | 'auto';
  /** The space between the children. Defaults to `md`. */
  gap?: GridGap;
  /**
   * How a row's children use its width. `stretch`, the default, shares it by `size`. Any other
   * value keeps each child at its own width, ignores `size`, and places the children on the row.
   */
  justify?: GridJustify;
};

/** The look of a card: a border, a shadow or a tinted fill. */
export type CardVariant = 'outlined' | 'elevated' | 'filled';

/** The tag of a card's title. */
export type CardHeadingLevel = 'h2' | 'h3' | 'h4' | 'h5' | 'h6';

/**
 * A box that groups media, a title, content and actions about one thing, such as a plan or a
 * product. `media`, `body` and `footer` each name one of the card's children by its uid, and
 * every child goes in one of them. A region that needs more than one widget names a layout child,
 * such as a `grid`. A card that leads somewhere puts a `link` with `variant: "button"` in its
 * footer: the card and its title take no `href`.
 */
export type CardProps = {
  /** The card's title, plain text, in the header. */
  title?: Localizable;
  /** A line below the title. It needs a `title`. */
  subtitle?: Localizable;
  /**
   * The tag of the title, for the outline of the page: `h3` by default. The title looks the same
   * at every level.
   */
  headingLevel?: CardHeadingLevel;
  /** `outlined` (the default) has a border, `elevated` a shadow, `filled` a tinted fill. */
  variant?: CardVariant;
  /**
   * The uid of the child shown first, edge to edge, such as an `image`. Text in it touches the
   * card's edges.
   */
  media?: string;
  /** The uid of the child below the header. It takes the free height of the card. */
  body?: string;
  /**
   * The uid of the child at the bottom of the card, such as a `link` or a `grid` of buttons.
   * Footers of cards side by side in a grid row line up.
   */
  footer?: string;
};

export type SidebarSide = 'start' | 'end';

export type SidebarSideSize = 'sm' | 'md' | 'lg';

/**
 * An app layout: the first child is the side region, such as a navigation menu, and the second
 * the main one. Below 768px of its own width the side region collapses into a drawer that a
 * toggle opens.
 */
export type SidebarProps = {
  /** The side the side region sits on: `start` (the default) or `end`. */
  side?: SidebarSide;
  /** The width of the side column: `sm`, `md` (the default) or `lg`. */
  sideSize?: SidebarSideSize;
  /** The name of the side region, and of the drawer. Defaults to "Menu". */
  sideLabel?: Localizable;
  /** The name of the button that opens the drawer. Defaults to "Open menu". */
  toggleLabel?: Localizable;
};

export type TabsProps = {
  defaultOpen?: string;
  renderMode?: 'all' | 'activeOnly';
  tabs: { label: Localizable; uid: string }[];
};
