import type { WidgetLoaders, WithWidget } from '@golemui/core';
import type { GolemWidget } from '@golemui/gui-shared/internals';

export const widgetLoaders: WidgetLoaders<React.ComponentType<WithWidget>, GolemWidget> = {
  // INTERACTIVE
  button: async () => (await import('./components/Button.js')).Button,
  link: async () => (await import('./components/Link.js')).Link,
  menuButton: async () => (await import('./components/MenuButton.js')).MenuButton,
  breadcrumb: async () => (await import('./components/Breadcrumb.js')).Breadcrumb,
  menu: async () => (await import('./components/Menu.js')).Menu,

  // CONTROLS
  calendar: async () => (await import('./components/Calendar.js')).Calendar,
  dateTimeCalendar: async () => (await import('./components/DateTimeCalendar.js')).DateTimeCalendar,
  currency: async () => (await import('./components/Currency.js')).Currency,
  dateInput: async () => (await import('./components/DateInput.js')).DateInput,
  datePicker: async () => (await import('./components/DatePicker.js')).DatePicker,
  dateTimePicker: async () => (await import('./components/DateTimePicker.js')).DateTimePicker,
  dropdown: async () => (await import('./components/Dropdown.js')).Dropdown,
  fileUpload: async () => (await import('./components/FileUpload.js')).FileUpload,
  list: async () => (await import('./components/List.js')).List,
  multiDropdown: async () => (await import('./components/MultiDropdown.js')).MultiDropdown,
  multiFileUpload: async () => (await import('./components/MultiFileUpload.js')).MultiFileUpload,
  multiList: async () => (await import('./components/MultiList.js')).MultiList,
  password: async () => (await import('./components/Password.js')).Password,
  textinput: async () => (await import('./components/TextInput.js')).TextInput,
  timeInput: async () => (await import('./components/TimeInput.js')).TimeInput,
  timePicker: async () => (await import('./components/TimePicker.js')).TimePicker,
  dateTimeInput: async () => (await import('./components/DateTimeInput.js')).DateTimeInput,
  textarea: async () => (await import('./components/TextArea.js')).TextArea,
  markdown: async () => (await import('./components/Markdown.js')).Markdown,
  checkbox: async () => (await import('./components/Checkbox.js')).Checkbox,
  toggle: async () => (await import('./components/Toggle.js')).Toggle,
  number: async () => (await import('./components/Number.js')).NumberInput,
  select: async () => (await import('./components/Select.js')).Select,
  radiogroup: async () => (await import('./components/RadioGroup.js')).RadioGroup,
  checkboxGroup: async () => (await import('./components/CheckboxGroup.js')).CheckboxGroup,
  rating: async () => (await import('./components/Rating.js')).Rating,
  otp: async () => (await import('./components/Otp.js')).Otp,
  slider: async () => (await import('./components/Slider.js')).Slider,
  rangeSlider: async () => (await import('./components/RangeSlider.js')).RangeSlider,
  rangeCalendar: async () => (await import('./components/RangeCalendar.js')).RangeCalendar,
  rangeDateInput: async () => (await import('./components/RangeDateInput.js')).RangeDateInput,
  rangeDatePicker: async () => (await import('./components/RangeDatePicker.js')).RangeDatePicker,
  rangeTimeInput: async () => (await import('./components/RangeTimeInput.js')).RangeTimeInput,
  rangeTimePicker: async () => (await import('./components/RangeTimePicker.js')).RangeTimePicker,
  rangeDateTimeCalendar: async () =>
    (await import('./components/RangeDateTimeCalendar.js')).RangeDateTimeCalendar,
  rangeDateTimeInput: async () =>
    (await import('./components/RangeDateTimeInput.js')).RangeDateTimeInput,
  rangeDateTimePicker: async () =>
    (await import('./components/RangeDateTimePicker.js')).RangeDateTimePicker,
  multiRangeCalendar: async () =>
    (await import('./components/MultiRangeCalendar.js')).MultiRangeCalendar,
  multiRangeDateInput: async () =>
    (await import('./components/MultiRangeDateInput.js')).MultiRangeDateInput,
  multiRangeTimeInput: async () =>
    (await import('./components/MultiRangeTimeInput.js')).MultiRangeTimeInput,
  multiRangeDateTimeInput: async () =>
    (await import('./components/MultiRangeDateTimeInput.js')).MultiRangeDateTimeInput,
  multiRangeDateTimeCalendar: async () =>
    (await import('./components/MultiRangeDateTimeCalendar.js')).MultiRangeDateTimeCalendar,
  multiRangeDateTimePicker: async () =>
    (await import('./components/MultiRangeDateTimePicker.js')).MultiRangeDateTimePicker,
  multiRangeDatePicker: async () =>
    (await import('./components/MultiRangeDatePicker.js')).MultiRangeDatePicker,
  multiRangeTimePicker: async () =>
    (await import('./components/MultiRangeTimePicker.js')).MultiRangeTimePicker,
  tags: async () => (await import('./components/Tags.js')).Tags,

  // REPEATER
  repeater: async () => (await import('./components/Repeater.js')).Repeater,

  // LAYOUTS
  grid: async () => (await import('./components/Grid.js')).Grid,
  sidebar: async () => (await import('./components/Sidebar.js')).Sidebar,
  tabs: async () => (await import('./components/Tabs.js')).Tabs,
  accordion: async () => (await import('./components/Accordion.js')).Accordion,
  card: async () => (await import('./components/Card.js')).Card,

  // DISPLAY
  alert: async () => (await import('./components/Alert.js')).Alert,
  badge: async () => (await import('./components/Badge.js')).Badge,
  image: async () => (await import('./components/Image.js')).Image,
  progress: async () => (await import('./components/Progress.js')).Progress,
  spinner: async () => (await import('./components/Spinner.js')).Spinner,
  chart: async () => (await import('./components/Chart.js')).Chart,
  table: async () => (await import('./components/Table.js')).Table,
  typography: async () => (await import('./components/Typography.js')).Typography,
  markdownText: async () => (await import('./components/MarkdownText.js')).MarkdownText,
};
