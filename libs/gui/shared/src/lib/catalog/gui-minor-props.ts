/** The buttons of a calendar: the change of the month and the choice of the year. */
const calendarProps = [
  'prevMonthIcon',
  'nextMonthIcon',
  'prevMonthAriaLabel',
  'nextMonthAriaLabel',
  'selectYearAriaLabel',
  'yearGridAriaLabel',
] as const;

/** The parts of a typed date, and the message for a date that does not exist. */
const typedDateProps = [
  'invalidDateMessage',
  'dayAriaLabel',
  'monthAriaLabel',
  'yearAriaLabel',
] as const;

/** The parts of a typed time. */
const typedTimeProps = ['hourAriaLabel', 'minuteAriaLabel', 'dayPeriodAriaLabel'] as const;

const dateLimitProps = ['minDateMessage', 'maxDateMessage'] as const;
const timeLimitProps = ['minTimeMessage', 'maxTimeMessage'] as const;
const dateTimeLimitProps = ['minDateTimeMessage', 'maxDateTimeMessage'] as const;

/** The names of the two typed values of a range, and for times also the text for a wrong order. */
const dateEndProps = ['startDateAriaLabel', 'endDateAriaLabel'] as const;
const dateTimeEndProps = ['startDateTimeAriaLabel', 'endDateTimeAriaLabel'] as const;
const timeEndProps = ['startTimeAriaLabel', 'endTimeAriaLabel', 'rangeOrderMessage'] as const;

/** The list that shows several ranges, and the buttons that edit one of them. */
const rangeListProps = [
  'removePillAriaLabel',
  'editLabel',
  'editAriaLabel',
  'confirmEditLabel',
  'cancelEditLabel',
  'editStartedMessage',
  'editCommittedMessage',
  'editCancelledMessage',
] as const;

const uploadProps = [
  'removeAriaLabel',
  'cancelAriaLabel',
  'retryAriaLabel',
  'removeIcon',
  'retryIcon',
  'maxSizeMessage',
  'acceptMessage',
  'interruptedMessage',
  'missingServiceMessage',
  'uploadedMessage',
  'removedMessage',
  'failedMessage',
] as const;

/**
 * The props of each widget type that only replace a default text or icon. A widget works without
 * them, so a short description of a widget type can leave them out.
 */
export const guiMinorProps = {
  calendar: calendarProps,
  dateTimeCalendar: [
    ...calendarProps,
    ...timeLimitProps,
    'disabledTimeRangeMessage',
    'noAvailableTimesMessage',
    'incompleteMessage',
  ],
  dateInput: [...typedDateProps, ...dateLimitProps, 'incompleteMessage'],
  datePicker: [
    ...calendarProps,
    ...typedDateProps,
    ...dateLimitProps,
    'disabledDateRangeMessage',
    'incompleteMessage',
    'toggleAriaLabel',
  ],
  dateTimeInput: [
    ...typedDateProps,
    ...typedTimeProps,
    ...dateLimitProps,
    ...timeLimitProps,
    'incompleteMessage',
  ],
  dateTimePicker: [
    ...calendarProps,
    ...typedDateProps,
    ...typedTimeProps,
    ...dateLimitProps,
    ...timeLimitProps,
    'disabledDateRangeMessage',
    'disabledTimeRangeMessage',
    'noAvailableTimesMessage',
    'incompleteMessage',
    'toggleAriaLabel',
  ],
  dropdown: ['toggleAriaLabel'],
  fileUpload: uploadProps,
  markdown: [
    'splitViewTitle',
    'toolbarAriaLabel',
    'headingTitle',
    'boldTitle',
    'italicTitle',
    'strikethroughTitle',
    'quoteTitle',
    'linkTitle',
    'orderedListTitle',
    'unorderedListTitle',
  ],
  multiDropdown: ['toggleAriaLabel', 'removeAriaLabel', 'removeIcon'],
  multiFileUpload: uploadProps,
  rangeSlider: ['startLabel', 'endLabel'],
  password: ['showPasswordIcon', 'hidePasswordIcon', 'showPasswordLabel', 'hidePasswordLabel'],
  multiRangeCalendar: [...calendarProps, ...rangeListProps, 'disabledDateRangeMessage'],
  multiRangeDateInput: [...typedDateProps, ...dateEndProps, ...rangeListProps, 'incompleteMessage'],
  multiRangeDatePicker: [
    ...calendarProps,
    ...typedDateProps,
    ...dateLimitProps,
    ...dateEndProps,
    ...rangeListProps,
    'disabledDateRangeMessage',
    'incompleteMessage',
    'toggleAriaLabel',
  ],
  multiRangeDateTimeInput: [
    ...typedDateProps,
    ...typedTimeProps,
    ...dateTimeLimitProps,
    ...dateTimeEndProps,
    ...rangeListProps,
    'incompleteMessage',
  ],
  multiRangeDateTimeCalendar: [
    ...calendarProps,
    ...dateTimeLimitProps,
    ...rangeListProps,
    'disabledRangeMessage',
    'noAvailableTimesMessage',
    'incompleteMessage',
    'dayCountAriaLabel',
    'disabledDayCountAriaLabel',
  ],
  multiRangeDateTimePicker: [
    ...calendarProps,
    ...typedDateProps,
    ...typedTimeProps,
    ...dateTimeLimitProps,
    ...dateTimeEndProps,
    ...rangeListProps,
    'disabledRangeMessage',
    'noAvailableTimesMessage',
    'incompleteMessage',
    'toggleAriaLabel',
    'dayCountAriaLabel',
    'disabledDayCountAriaLabel',
  ],
  rangeCalendar: [...calendarProps, 'disabledDateRangeMessage'],
  rangeDateInput: [...typedDateProps, ...dateEndProps, 'incompleteMessage'],
  rangeDatePicker: [
    ...calendarProps,
    ...typedDateProps,
    ...dateLimitProps,
    ...dateEndProps,
    'disabledDateRangeMessage',
    'incompleteMessage',
    'toggleAriaLabel',
  ],
  rangeDateTimeInput: [
    ...typedDateProps,
    ...typedTimeProps,
    ...dateTimeLimitProps,
    ...dateTimeEndProps,
    'incompleteMessage',
  ],
  rangeDateTimeCalendar: [
    ...calendarProps,
    ...dateTimeLimitProps,
    'disabledRangeMessage',
    'noAvailableTimesMessage',
    'incompleteMessage',
    'disabledDayCountAriaLabel',
  ],
  rangeDateTimePicker: [
    ...calendarProps,
    ...typedDateProps,
    ...typedTimeProps,
    ...dateTimeLimitProps,
    ...dateTimeEndProps,
    'disabledRangeMessage',
    'noAvailableTimesMessage',
    'incompleteMessage',
    'toggleAriaLabel',
    'disabledDayCountAriaLabel',
  ],
  rangeTimeInput: [...typedTimeProps, ...timeLimitProps, ...timeEndProps, 'incompleteMessage'],
  rangeTimePicker: [
    ...typedTimeProps,
    ...timeLimitProps,
    ...timeEndProps,
    'disabledRangeMessage',
    'noAvailableTimesMessage',
    'incompleteMessage',
    'toggleAriaLabel',
  ],
  multiRangeTimeInput: [
    ...typedTimeProps,
    ...timeLimitProps,
    ...timeEndProps,
    ...rangeListProps,
    'incompleteMessage',
  ],
  multiRangeTimePicker: [
    ...typedTimeProps,
    ...timeLimitProps,
    ...timeEndProps,
    ...rangeListProps,
    'disabledRangeMessage',
    'noAvailableTimesMessage',
    'incompleteMessage',
    'toggleAriaLabel',
  ],
  select: ['invalidOptionMessage'],
  tags: ['removeAriaLabel', 'removeIcon'],
  timeInput: [...typedTimeProps, ...timeLimitProps, 'incompleteMessage'],
  timePicker: [
    ...typedTimeProps,
    ...timeLimitProps,
    'disabledRangeMessage',
    'noAvailableTimesMessage',
    'incompleteMessage',
    'toggleAriaLabel',
  ],
} as const;
