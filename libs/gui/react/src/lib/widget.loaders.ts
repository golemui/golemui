import type { WidgetLoaders, WithWidget } from '@golemui/core';
import type { GolemWidget } from '@golemui/gui-shared/internals';

export const widgetLoaders: WidgetLoaders<React.ComponentType<WithWidget>, GolemWidget> = {
  // INTERACTIVE
  button: async () => (await import('./components/Button')).Button,
  link: async () => (await import('./components/Link')).Link,
  menuButton: async () => (await import('./components/MenuButton')).MenuButton,
  breadcrumb: async () => (await import('./components/Breadcrumb')).Breadcrumb,
  menu: async () => (await import('./components/Menu')).Menu,

  // CONTROLS
  calendar: async () => (await import('./components/Calendar')).Calendar,
  dateTimeCalendar: async () => (await import('./components/DateTimeCalendar')).DateTimeCalendar,
  currency: async () => (await import('./components/Currency')).Currency,
  dateInput: async () => (await import('./components/DateInput')).DateInput,
  datePicker: async () => (await import('./components/DatePicker')).DatePicker,
  dateTimePicker: async () => (await import('./components/DateTimePicker')).DateTimePicker,
  dropdown: async () => (await import('./components/Dropdown')).Dropdown,
  fileUpload: async () => (await import('./components/FileUpload')).FileUpload,
  list: async () => (await import('./components/List')).List,
  multiDropdown: async () => (await import('./components/MultiDropdown')).MultiDropdown,
  multiFileUpload: async () => (await import('./components/MultiFileUpload')).MultiFileUpload,
  multiList: async () => (await import('./components/MultiList')).MultiList,
  password: async () => (await import('./components/Password')).Password,
  textinput: async () => (await import('./components/TextInput')).TextInput,
  timeInput: async () => (await import('./components/TimeInput')).TimeInput,
  timePicker: async () => (await import('./components/TimePicker')).TimePicker,
  dateTimeInput: async () => (await import('./components/DateTimeInput')).DateTimeInput,
  textarea: async () => (await import('./components/TextArea')).TextArea,
  markdown: async () => (await import('./components/Markdown')).Markdown,
  checkbox: async () => (await import('./components/Checkbox')).Checkbox,
  toggle: async () => (await import('./components/Toggle')).Toggle,
  number: async () => (await import('./components/Number')).NumberInput,
  select: async () => (await import('./components/Select')).Select,
  radiogroup: async () => (await import('./components/RadioGroup')).RadioGroup,
  checkboxGroup: async () => (await import('./components/CheckboxGroup')).CheckboxGroup,
  rating: async () => (await import('./components/Rating')).Rating,
  otp: async () => (await import('./components/Otp')).Otp,
  slider: async () => (await import('./components/Slider')).Slider,
  rangeSlider: async () => (await import('./components/RangeSlider')).RangeSlider,
  rangeCalendar: async () => (await import('./components/RangeCalendar')).RangeCalendar,
  rangeDateInput: async () => (await import('./components/RangeDateInput')).RangeDateInput,
  rangeDatePicker: async () => (await import('./components/RangeDatePicker')).RangeDatePicker,
  rangeTimeInput: async () => (await import('./components/RangeTimeInput')).RangeTimeInput,
  rangeTimePicker: async () => (await import('./components/RangeTimePicker')).RangeTimePicker,
  rangeDateTimeCalendar: async () =>
    (await import('./components/RangeDateTimeCalendar')).RangeDateTimeCalendar,
  rangeDateTimeInput: async () =>
    (await import('./components/RangeDateTimeInput')).RangeDateTimeInput,
  rangeDateTimePicker: async () =>
    (await import('./components/RangeDateTimePicker')).RangeDateTimePicker,
  multiRangeCalendar: async () =>
    (await import('./components/MultiRangeCalendar')).MultiRangeCalendar,
  multiRangeDateInput: async () =>
    (await import('./components/MultiRangeDateInput')).MultiRangeDateInput,
  multiRangeTimeInput: async () =>
    (await import('./components/MultiRangeTimeInput')).MultiRangeTimeInput,
  multiRangeDateTimeInput: async () =>
    (await import('./components/MultiRangeDateTimeInput')).MultiRangeDateTimeInput,
  multiRangeDateTimeCalendar: async () =>
    (await import('./components/MultiRangeDateTimeCalendar')).MultiRangeDateTimeCalendar,
  multiRangeDateTimePicker: async () =>
    (await import('./components/MultiRangeDateTimePicker')).MultiRangeDateTimePicker,
  multiRangeDatePicker: async () =>
    (await import('./components/MultiRangeDatePicker')).MultiRangeDatePicker,
  multiRangeTimePicker: async () =>
    (await import('./components/MultiRangeTimePicker')).MultiRangeTimePicker,
  tags: async () => (await import('./components/Tags')).Tags,

  // REPEATER
  repeater: async () => (await import('./components/Repeater')).Repeater,

  // LAYOUTS
  grid: async () => (await import('./components/Grid')).Grid,
  sidebar: async () => (await import('./components/Sidebar')).Sidebar,
  tabs: async () => (await import('./components/Tabs')).Tabs,
  accordion: async () => (await import('./components/Accordion')).Accordion,
  card: async () => (await import('./components/Card')).Card,

  // DISPLAY
  alert: async () => (await import('./components/Alert')).Alert,
  badge: async () => (await import('./components/Badge')).Badge,
  image: async () => (await import('./components/Image')).Image,
  progress: async () => (await import('./components/Progress')).Progress,
  spinner: async () => (await import('./components/Spinner')).Spinner,
  chart: async () => (await import('./components/Chart')).Chart,
  table: async () => (await import('./components/Table')).Table,
  typography: async () => (await import('./components/Typography')).Typography,
  markdownText: async () => (await import('./components/MarkdownText')).MarkdownText,
};
