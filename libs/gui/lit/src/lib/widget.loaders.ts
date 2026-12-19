import type { WidgetLoaders, WithWidget } from '@golemui/core';
import type { GolemWidget } from '@golemui/gui-shared/internals';
import { type Type } from '@golemui/lit';

export const widgetLoaders: WidgetLoaders<Type<WithWidget>, GolemWidget> = {
  // ACTION
  button: async () => (await import('./components/button.element.js')).ButtonElement,
  link: async () => (await import('./components/link.element.js')).LinkElement,
  menuButton: async () => (await import('./components/menu-button.element.js')).MenuButtonElement,
  breadcrumb: async () => (await import('./components/breadcrumb.element.js')).BreadcrumbElement,
  menu: async () => (await import('./components/menu.element.js')).MenuElement,

  // INPUTS
  calendar: async () => (await import('./components/calendar.element.js')).CalendarElement,
  dateTimeCalendar: async () =>
    (await import('./components/date-time-calendar.element.js')).DateTimeCalendarElement,
  rangeCalendar: async () =>
    (await import('./components/range-calendar.element.js')).RangeCalendarElement,
  rangeDateInput: async () =>
    (await import('./components/range-date-input.element.js')).RangeDateInputElement,
  rangeDatePicker: async () =>
    (await import('./components/range-date-picker.element.js')).RangeDatePickerElement,
  rangeTimeInput: async () =>
    (await import('./components/range-time-input.element.js')).RangeTimeInputElement,
  rangeTimePicker: async () =>
    (await import('./components/range-time-picker.element.js')).RangeTimePickerElement,
  rangeDateTimeCalendar: async () =>
    (await import('./components/range-date-time-calendar.element.js')).RangeDateTimeCalendarElement,
  rangeDateTimeInput: async () =>
    (await import('./components/range-date-time-input.element.js')).RangeDateTimeInputElement,
  rangeDateTimePicker: async () =>
    (await import('./components/range-date-time-picker.element.js')).RangeDateTimePickerElement,
  multiRangeCalendar: async () =>
    (await import('./components/multi-range-calendar.element.js')).MultiRangeCalendarElement,
  multiRangeDateInput: async () =>
    (await import('./components/multi-range-date-input.element.js')).MultiRangeDateInputElement,
  multiRangeTimeInput: async () =>
    (await import('./components/multi-range-time-input.element.js')).MultiRangeTimeInputElement,
  multiRangeDateTimeInput: async () =>
    (await import('./components/multi-range-date-time-input.element.js'))
      .MultiRangeDateTimeInputElement,
  multiRangeDateTimeCalendar: async () =>
    (await import('./components/multi-range-date-time-calendar.element.js'))
      .MultiRangeDateTimeCalendarElement,
  multiRangeDateTimePicker: async () =>
    (await import('./components/multi-range-date-time-picker.element.js'))
      .MultiRangeDateTimePickerElement,
  multiRangeDatePicker: async () =>
    (await import('./components/multi-range-date-picker.element.js')).MultiRangeDatePickerElement,
  multiRangeTimePicker: async () =>
    (await import('./components/multi-range-time-picker.element.js')).MultiRangeTimePickerElement,
  currency: async () => (await import('./components/currency.element.js')).CurrencyElement,
  dateInput: async () => (await import('./components/date.element.js')).DateElement,
  datePicker: async () => (await import('./components/date-picker.element.js')).DatePickerElement,
  dateTimePicker: async () =>
    (await import('./components/date-time-picker.element.js')).DateTimePickerElement,
  dropdown: async () => (await import('./components/dropdown.element.js')).DropdownElement,
  fileUpload: async () => (await import('./components/file-upload.element.js')).FileUploadElement,
  list: async () => (await import('./components/list.element.js')).ListElement,
  markdown: async () => (await import('./components/markdown.element.js')).MarkdownElement,
  multiDropdown: async () =>
    (await import('./components/multi-dropdown.element.js')).MultiDropdownElement,
  multiFileUpload: async () =>
    (await import('./components/multi-file-upload.element.js')).MultiFileUploadElement,
  multiList: async () => (await import('./components/multi-list.element.js')).MultiListElement,
  password: async () => (await import('./components/password.element.js')).PasswordElement,
  textinput: async () => (await import('./components/textinput.element.js')).TextinputElement,
  timeInput: async () => (await import('./components/time.element.js')).TimeElement,
  timePicker: async () => (await import('./components/time-picker.element.js')).TimePickerElement,
  dateTimeInput: async () => (await import('./components/date-time.element.js')).DateTimeElement,
  textarea: async () => (await import('./components/textarea.element.js')).TextareaElement,
  toggle: async () => (await import('./components/toggle.element.js')).ToggleElement,
  checkbox: async () => (await import('./components/checkbox.element.js')).CheckboxElement,
  number: async () => (await import('./components/number.element.js')).NumberElement,
  radiogroup: async () => (await import('./components/radiogroup.element.js')).RadiogroupElement,
  checkboxGroup: async () =>
    (await import('./components/checkbox-group.element.js')).CheckboxGroupElement,
  rating: async () => (await import('./components/rating.element.js')).RatingElement,
  otp: async () => (await import('./components/otp.element.js')).OtpElement,
  slider: async () => (await import('./components/slider.element.js')).SliderElement,
  rangeSlider: async () =>
    (await import('./components/range-slider.element.js')).RangeSliderElement,
  select: async () => (await import('./components/select.element.js')).SelectElement,
  tags: async () => (await import('./components/tags.element.js')).TagsElement,

  // REPEATER
  repeater: async () => (await import('./components/repeater.element.js')).RepeaterElement,

  // LAYOUTS
  grid: async () => (await import('./components/grid.element.js')).GridElement,
  sidebar: async () => (await import('./components/sidebar.element.js')).SidebarElement,
  tabs: async () => (await import('./components/tabs.element.js')).TabsElement,
  accordion: async () => (await import('./components/accordion.element.js')).AccordionElement,
  card: async () => (await import('./components/card.element.js')).CardElement,

  // DISPLAY
  alert: async () => (await import('./components/alert.element.js')).AlertElement,
  badge: async () => (await import('./components/badge.element.js')).BadgeElement,
  image: async () => (await import('./components/image.element.js')).ImageElement,
  progress: async () => (await import('./components/progress.element.js')).ProgressElement,
  spinner: async () => (await import('./components/spinner.element.js')).SpinnerElement,
  chart: async () => (await import('./components/chart.element.js')).ChartElement,
  table: async () => (await import('./components/table.element.js')).TableElement,
  typography: async () => (await import('./components/typography.element.js')).TypographyElement,
  markdownText: async () =>
    (await import('./components/markdown-text.element.js')).MarkdownTextElement,
};
