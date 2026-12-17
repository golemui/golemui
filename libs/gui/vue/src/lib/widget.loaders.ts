import type { WidgetLoaders, WithWidget } from '@golemui/core';
import type { GolemWidget } from '@golemui/gui-shared/internals';
import type { Component } from 'vue';

export const widgetLoaders: WidgetLoaders<Component<WithWidget>, GolemWidget> = {
  // INTERACTIVE
  button: async () => (await import('./components/Button.vue')).default,
  link: async () => (await import('./components/Link.vue')).default,
  menuButton: async () => (await import('./components/MenuButton.vue')).default,
  breadcrumb: async () => (await import('./components/Breadcrumb.vue')).default,
  menu: async () => (await import('./components/Menu.vue')).default,

  // CONTROLS
  calendar: async () => (await import('./components/Calendar.vue')).default,
  dateTimeCalendar: async () => (await import('./components/DateTimeCalendar.vue')).default,
  currency: async () => (await import('./components/Currency.vue')).default,
  dateInput: async () => (await import('./components/DateInput.vue')).default,
  datePicker: async () => (await import('./components/DatePicker.vue')).default,
  dateTimePicker: async () => (await import('./components/DateTimePicker.vue')).default,
  dropdown: async () => (await import('./components/Dropdown.vue')).default,
  fileUpload: async () => (await import('./components/FileUpload.vue')).default,
  list: async () => (await import('./components/List.vue')).default,
  multiDropdown: async () => (await import('./components/MultiDropdown.vue')).default,
  multiFileUpload: async () => (await import('./components/MultiFileUpload.vue')).default,
  multiList: async () => (await import('./components/MultiList.vue')).default,
  password: async () => (await import('./components/Password.vue')).default,
  textinput: async () => (await import('./components/TextInput.vue')).default,
  timeInput: async () => (await import('./components/TimeInput.vue')).default,
  timePicker: async () => (await import('./components/TimePicker.vue')).default,
  dateTimeInput: async () => (await import('./components/DateTimeInput.vue')).default,
  textarea: async () => (await import('./components/TextArea.vue')).default,
  markdown: async () => (await import('./components/Markdown.vue')).default,
  checkbox: async () => (await import('./components/Checkbox.vue')).default,
  toggle: async () => (await import('./components/Toggle.vue')).default,
  number: async () => (await import('./components/NumberInput.vue')).default,
  select: async () => (await import('./components/Select.vue')).default,
  radiogroup: async () => (await import('./components/RadioGroup.vue')).default,
  checkboxGroup: async () => (await import('./components/CheckboxGroup.vue')).default,
  rating: async () => (await import('./components/Rating.vue')).default,
  otp: async () => (await import('./components/Otp.vue')).default,
  slider: async () => (await import('./components/Slider.vue')).default,
  rangeSlider: async () => (await import('./components/RangeSlider.vue')).default,
  rangeCalendar: async () => (await import('./components/RangeCalendar.vue')).default,
  rangeDateInput: async () => (await import('./components/RangeDateInput.vue')).default,
  rangeDatePicker: async () => (await import('./components/RangeDatePicker.vue')).default,
  rangeTimeInput: async () => (await import('./components/RangeTimeInput.vue')).default,
  rangeTimePicker: async () => (await import('./components/RangeTimePicker.vue')).default,
  rangeDateTimeCalendar: async () =>
    (await import('./components/RangeDateTimeCalendar.vue')).default,
  rangeDateTimeInput: async () => (await import('./components/RangeDateTimeInput.vue')).default,
  rangeDateTimePicker: async () => (await import('./components/RangeDateTimePicker.vue')).default,
  multiRangeCalendar: async () => (await import('./components/MultiRangeCalendar.vue')).default,
  multiRangeDateInput: async () => (await import('./components/MultiRangeDateInput.vue')).default,
  multiRangeTimeInput: async () => (await import('./components/MultiRangeTimeInput.vue')).default,
  multiRangeDateTimeInput: async () =>
    (await import('./components/MultiRangeDateTimeInput.vue')).default,
  multiRangeDateTimeCalendar: async () =>
    (await import('./components/MultiRangeDateTimeCalendar.vue')).default,
  multiRangeDateTimePicker: async () =>
    (await import('./components/MultiRangeDateTimePicker.vue')).default,
  multiRangeDatePicker: async () => (await import('./components/MultiRangeDatePicker.vue')).default,
  multiRangeTimePicker: async () => (await import('./components/MultiRangeTimePicker.vue')).default,
  tags: async () => (await import('./components/Tags.vue')).default,

  // REPEATER
  repeater: async () => (await import('./components/Repeater.vue')).default,

  // LAYOUTS
  grid: async () => (await import('./components/Grid.vue')).default,
  sidebar: async () => (await import('./components/Sidebar.vue')).default,
  tabs: async () => (await import('./components/Tabs.vue')).default,
  accordion: async () => (await import('./components/Accordion.vue')).default,
  card: async () => (await import('./components/Card.vue')).default,

  // DISPLAY
  alert: async () => (await import('./components/Alert.vue')).default,
  badge: async () => (await import('./components/Badge.vue')).default,
  image: async () => (await import('./components/Image.vue')).default,
  progress: async () => (await import('./components/Progress.vue')).default,
  spinner: async () => (await import('./components/Spinner.vue')).default,
  chart: async () => (await import('./components/Chart.vue')).default,
  table: async () => (await import('./components/Table.vue')).default,
  typography: async () => (await import('./components/Typography.vue')).default,
  markdownText: async () => (await import('./components/MarkdownText.vue')).default,
};
