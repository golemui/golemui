import { unit } from 'skillunit/vitest';
import { expect } from 'vitest';
import {
  actionWidgets,
  displayWidgets,
  inputWidgets,
  layoutWidgets,
  type GolemWidget,
} from '@golemui/gui-shared/internals';

const TARGET = './skills/golemui/references/widgets-index.md';
const REFERENCE = 'https://golemui.com/json/widgets-reference';

/**
 * The page of each built-in widget under its category folder. The docs site is not in this repo,
 * so the page names are written here. The type makes the list follow the widgets of the code: a
 * new widget type without a page, or a page of a removed type, fails the type-check.
 */
const PAGE = {
  calendar: 'calendar',
  checkbox: 'checkbox',
  checkboxGroup: 'checkbox-group',
  currency: 'currency',
  dateInput: 'dateinput',
  datePicker: 'date-picker',
  dateTimeCalendar: 'datetimecalendar',
  dateTimeInput: 'datetimeinput',
  dateTimePicker: 'datetimepicker',
  dropdown: 'dropdown',
  fileUpload: 'file-upload',
  list: 'list',
  markdown: 'markdown',
  multiDropdown: 'multi-dropdown',
  multiFileUpload: 'multi-file-upload',
  multiList: 'multi-list',
  // A multi range widget has the page of its range widget.
  multiRangeCalendar: 'range-calendar',
  multiRangeDateInput: 'range-date-input',
  multiRangeDatePicker: 'range-date-picker',
  multiRangeDateTimeCalendar: 'range-datetime-calendar',
  multiRangeDateTimeInput: 'range-datetime-input',
  multiRangeDateTimePicker: 'range-datetime-picker',
  multiRangeTimeInput: 'range-time-input',
  multiRangeTimePicker: 'range-time-picker',
  number: 'number',
  otp: 'otp',
  password: 'password',
  radiogroup: 'radiogroup',
  rangeCalendar: 'range-calendar',
  rangeDateInput: 'range-date-input',
  rangeDatePicker: 'range-date-picker',
  rangeDateTimeCalendar: 'range-datetime-calendar',
  rangeDateTimeInput: 'range-datetime-input',
  rangeDateTimePicker: 'range-datetime-picker',
  rangeSlider: 'range-slider',
  rangeTimeInput: 'range-time-input',
  rangeTimePicker: 'range-time-picker',
  rating: 'rating',
  repeater: 'repeater',
  select: 'select',
  slider: 'slider',
  tags: 'tags',
  textarea: 'textarea',
  textinput: 'textinput',
  timeInput: 'timeinput',
  timePicker: 'timepicker',
  toggle: 'toggle',
  button: 'button',
  link: 'link',
  menuButton: 'menu-button',
  breadcrumb: 'breadcrumb',
  menu: 'menu',
  alert: 'alert',
  badge: 'badge',
  chart: 'chart',
  image: 'image',
  markdownText: 'markdown-text',
  progress: 'progress',
  spinner: 'spinner',
  table: 'table',
  typography: 'typography',
  accordion: 'accordion',
  card: 'card',
  grid: 'grid',
  sidebar: 'sidebar',
  tabs: 'tabs',
} satisfies Record<GolemWidget, string>;

/**
 * The lines of one section: one per widget type of the list, sorted by name, then the overview of
 * the category.
 */
function sectionLines(types: readonly GolemWidget[], folder: string): string {
  const sorted = [...types].sort((a, b) => a.localeCompare(b));
  const lines = sorted.map((type) => `- \`${type}\` - ${REFERENCE}/${folder}/${PAGE[type]}.md`);
  lines.push(`- Category overview - ${REFERENCE}/${folder}/overview.md`);
  return lines.join('\n');
}

/** Each type of the code is in one list, and has a page. */
function checkSection(types: readonly GolemWidget[], others: readonly GolemWidget[][]) {
  expect(types.length).toBeGreaterThan(0);
  for (const type of types) {
    expect(PAGE[type]).toMatch(/^[a-z-]+$/);
    for (const other of others) expect(other).not.toContain(type);
  }
}

unit('widgets-index-input', { target: TARGET }, (u) => {
  checkSection(inputWidgets, [[...actionWidgets], [...displayWidgets], [...layoutWidgets]]);
  u.markdown(sectionLines(inputWidgets, 'input-fields'));
});

unit('widgets-index-action', { target: TARGET }, (u) => {
  checkSection(actionWidgets, [[...inputWidgets], [...displayWidgets], [...layoutWidgets]]);
  u.markdown(sectionLines(actionWidgets, 'interactive-fields'));
});

unit('widgets-index-display', { target: TARGET }, (u) => {
  checkSection(displayWidgets, [[...inputWidgets], [...actionWidgets], [...layoutWidgets]]);
  u.markdown(sectionLines(displayWidgets, 'display-fields'));
});

unit('widgets-index-layout', { target: TARGET }, (u) => {
  checkSection(layoutWidgets, [[...inputWidgets], [...actionWidgets], [...displayWidgets]]);
  u.markdown(sectionLines(layoutWidgets, 'layout-fields'));
});
